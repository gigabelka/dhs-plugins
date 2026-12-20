#!/usr/bin/env python3
"""Small live probe for the OmniVoice long-form API.

The script talks to an already running OmniVoice HTTP server; it does not load
the TTS model itself. Optional Whisper transcription runs locally on CUDA.

Example:
    python tools/omnivoice_probe.py stress --seeds 0 1 2
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import unicodedata
import wave
from pathlib import Path

import numpy as np
import requests


def post_stream(base_url: str, text: str, settings: dict, timeout: float = 180.0):
    form = {"tts_text": text, **settings}
    started = time.perf_counter()
    response = requests.post(
        f"{base_url.rstrip('/')}/longform/stream", data=form, timeout=timeout
    )
    elapsed = time.perf_counter() - started
    if response.status_code != 200:
        raise RuntimeError(f"HTTP {response.status_code}: {response.text[:500]}")
    sample_rate = int(response.headers.get("X-Sample-Rate", "24000"))
    pcm = np.frombuffer(response.content, dtype="<i2").astype(np.float32) / 32768.0
    return pcm, sample_rate, elapsed


def write_wav(path: Path, audio: np.ndarray, sample_rate: int):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sample_rate)
        handle.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())


_ASR = None


def transcribe(audio: np.ndarray, sample_rate: int, language: str = "russian") -> str:
    global _ASR
    if _ASR is None:
        import torch
        from transformers import pipeline

        _ASR = pipeline(
            "automatic-speech-recognition",
            model="openai/whisper-large-v3-turbo",
            device=0,
            dtype=torch.float16,
        )
    result = _ASR(
        {"array": audio, "sampling_rate": sample_rate},
        generate_kwargs={"language": language, "task": "transcribe"},
        return_timestamps=True,
    )
    return result["text"].strip()


def words(text: str) -> list[str]:
    plain = "".join(
        char
        for char in unicodedata.normalize("NFKD", text.lower().replace("ё", "е"))
        if not unicodedata.combining(char)
    )
    return re.findall(r"\w+", plain, flags=re.UNICODE)


def word_recall(reference: str, hypothesis: str) -> float:
    import difflib

    left, right = words(reference), words(hypothesis)
    matcher = difflib.SequenceMatcher(None, left, right, autojunk=False)
    return sum(block.size for block in matcher.get_matching_blocks()) / max(1, len(left))


def stress_features(audio: np.ndarray, sample_rate: int) -> dict:
    hop = 256
    frame_length = 1024
    count = max(1, (len(audio) - frame_length) // hop + 1)
    indices = np.arange(frame_length)[None, :] + hop * np.arange(count)[:, None]
    frames = audio[indices]
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    active = np.flatnonzero(rms > max(float(rms.max()) * 0.12, 1e-5))
    if len(active):
        trimmed = audio[active[0] * hop : (active[-1] + 1) * hop + frame_length]
        rms = rms[active[0] : active[-1] + 1]
    else:
        trimmed = audio
    count = len(rms) // 4
    quarters = [
        float(np.sqrt(np.mean(rms[index * count : (index + 1) * count] ** 2)))
        for index in range(4)
    ]
    return {
        "seconds": round(len(trimmed) / sample_rate, 3),
        "rms_quarters": [round(value, 4) for value in quarters],
    }


def stress_suite(args):
    settings = {
        "mode": "zero_shot",
        "spk_id": args.voice,
        "language": "Russian",
        "target_tokens": "120",
        "boundary_overlap_ms": "10",
    }
    variants = {
        "none": "замок",
        "castle_correct": "за\u0301мок",
        "lock_correct": "замо\u0301к",
        "castle_upper": "зАмок",
        "lock_upper": "замОк",
    }
    output = []
    for name, word in variants.items():
        text = word + "."
        for seed in args.seeds:
            audio, sample_rate, elapsed = post_stream(
                args.base_url, text, {**settings, "seed": str(seed)}
            )
            item = {
                "variant": name,
                "text": text,
                "seed": seed,
                "elapsed": round(elapsed, 2),
                "audio_seconds": round(len(audio) / sample_rate, 2),
                **stress_features(audio, sample_rate),
            }
            if args.asr:
                item["asr"] = transcribe(audio, sample_rate)
                item["recall"] = round(word_recall(text, item["asr"]), 3)
            if args.out:
                write_wav(Path(args.out) / f"stress-{name}-{seed}.wav", audio, sample_rate)
            print(json.dumps(item, ensure_ascii=False), flush=True)
            output.append(item)
    return output


def recall_suite(args):
    settings = {
        "mode": "zero_shot",
        "spk_id": args.voice,
        "language": "Russian",
        "target_tokens": str(args.target_tokens),
        "boundary_overlap_ms": str(args.overlap),
    }
    if args.steps is not None:
        settings["flow_steps"] = str(args.steps)
    output = []
    for variant, text in args.text:
        for seed in args.seeds:
            audio, sample_rate, elapsed = post_stream(
                args.base_url, text, {**settings, "seed": str(seed)}
            )
            asr = transcribe(audio, sample_rate)
            item = {
                "variant": variant,
                "text": text,
                "seed": seed,
                "elapsed": round(elapsed, 2),
                "audio_seconds": round(len(audio) / sample_rate, 2),
                "recall": round(word_recall(text, asr), 3),
                "asr": asr,
            }
            print(json.dumps(item, ensure_ascii=False), flush=True)
            output.append(item)
    return output


def params_suite(args):
    """One-factor-at-a-time comparison against the recommended settings."""
    settings = {
        "mode": "zero_shot",
        "spk_id": args.voice,
        "language": "Russian",
        "target_tokens": "120",
        "boundary_overlap_ms": "10",
    }
    if args.steps is not None:
        settings["flow_steps"] = str(args.steps)
    output = []
    for group, field, values in (
        ("steps", "flow_steps", args.steps_list),
        ("target_tokens", "target_tokens", args.target_list),
        ("overlap", "boundary_overlap_ms", args.overlap_list),
    ):
        for value in values:
            variant = f"{group}={value}"
            for seed in args.seeds:
                run_settings = {**settings, field: str(value), "seed": str(seed)}
                audio, sample_rate, elapsed = post_stream(
                    args.base_url, args.text, run_settings
                )
                asr = transcribe(audio, sample_rate)
                item = {
                    "variant": variant,
                    "group": group,
                    "value": value,
                    "seed": seed,
                    "elapsed": round(elapsed, 2),
                    "audio_seconds": round(len(audio) / sample_rate, 2),
                    "rtf": round(elapsed / (len(audio) / sample_rate), 3),
                    "recall": round(word_recall(args.text, asr), 3),
                    "asr": asr,
                }
                print(json.dumps(item, ensure_ascii=False), flush=True)
                output.append(item)
    return output


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("suite", choices=["stress", "recall", "params"])
    parser.add_argument("--base-url", default="http://127.0.0.1:50000")
    parser.add_argument("--voice", default="test6")
    parser.add_argument("--seeds", type=int, nargs="+", default=[0])
    parser.add_argument("--target-tokens", type=int, default=120)
    parser.add_argument("--steps", type=int, default=None)
    parser.add_argument("--overlap", type=int, default=10)
    parser.add_argument("--steps-list", type=int, nargs="+", default=[16, 24, 32, 48])
    parser.add_argument("--target-list", type=int, nargs="+", default=[48, 80, 120, 160, 240])
    parser.add_argument("--overlap-list", type=int, nargs="+", default=[0, 10, 20])
    parser.add_argument(
        "--default-text",
        default=(
            "Сегодня мы разберём, как работает новая модель синтеза речи. "
            "Она обучена на большом количестве языков и умеет сохранять голос "
            "по короткому образцу. При этом качество зависит от длины сегмента, "
            "числа шагов генерации и правильной пунктуации. Слишком длинная "
            "фраза может потерять слова, а слишком короткая теряет "
            "выразительность. Поэтому важно подобрать баланс между скоростью "
            "и точностью. Проверим несколько настроек и сравним результат."
        ),
    )
    parser.add_argument("--asr", action="store_true", default=True)
    parser.add_argument("--out", default=None)
    parser.add_argument(
        "--text",
        action="append",
        nargs=2,
        metavar=("VARIANT", "TEXT"),
        default=None,
    )
    args = parser.parse_args()
    if args.suite == "stress":
        stress_suite(args)
    elif args.suite == "recall":
        recall_suite(args)
    else:
        args.text = args.default_text
        params_suite(args)


if __name__ == "__main__":
    sys.exit(main())
