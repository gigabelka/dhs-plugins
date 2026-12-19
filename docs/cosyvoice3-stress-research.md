# CosyVoice3 и явное ударение в русском тексте

**Дата проверки:** 2026-12-19.

**Закреплённый срез кода:** официальный репозиторий [FunAudioLLM/CosyVoice](https://github.com/FunAudioLLM/CosyVoice); на дату проверки GitHub перенаправляет его в канонический [QwenAudio/CosyVoice](https://github.com/QwenAudio/CosyVoice), проверен коммит [`06becc8476ae40d1cb9afe8143e7311e650a301c`](https://github.com/QwenAudio/CosyVoice/tree/06becc8476ae40d1cb9afe8143e7311e650a301c) (main от 2026-12-11).

**Закреплённая модель:** [FunAudioLLM/Fun-CosyVoice3-0.5B-2512](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512), ревизия [`29e01c4e8d000f4bcd70751be16fa94bf3d85a18`](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/tree/29e01c4e8d000f4bcd70751be16fa94bf3d85a18).

## Короткий ответ

| Вопрос | Вывод |
|---|---|
| Поддерживает ли CosyVoice3 русский? | **Да, русский официально заявлен** среди 9 языков модели. Это не отдельный русский фронтенд и не русский фонемный словарь: используется общий Qwen2 BPE-токенизатор из `CosyVoice-BlankEN`. |
| Есть ли штатный способ явно задать ударение в русском? | **Нет документированного интерфейса или разметки ударения.** В коде нет разбора U+0301, предкомпонованных ударных букв, апострофа как ударения, SSML или русских фонемных токенов. |
| Значит ли это, что U+0301 игнорируется? | **Нет, это разные утверждения.** Проверка токенизатора показывает, что combining acute U+0301 не удаляется и кодируется отдельным BPE-токеном (id 53839). Дойдёт ли он до аудиомодели при штатном `text_frontend=True` и изменит ли ударение — это не проверено; влиять на ударение он может только как обычный текстовый признак, без гарантии. |
| Какие обходные пути подтверждены? | **Официально для русского — ни одного подтверждённого способа именно управлять ударением.** Официально заявленное pronunciation inpainting работает для **китайского пиньиня** и **английских CMU-фонем**; оно не покрывает русский. Есть сторонний практический приём сообщества (FastCosyVoice): передавать `U+0301` после ударной гласной; см. §8. Это нештатная эмпирика без независимой проверки качества, а не гарантия. |

Иными словами: **русский язык поддерживается, управление русским ударением — нет (по официальным первоисточникам).** Нельзя обещать, что добавление акута заставит модель перенести ударение, и нельзя утверждать, что модель гарантированно его проигнорирует: официального теста или описания такого поведения нет.

## 1. Русский язык: что заявлено официально

- В [README репозитория, строки 15–20](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/README.md#L15-L20):
  > **Language Coverage**: Covers 9 common languages (Chinese, English, Japanese, Korean, German, Spanish, French, Italian, Russian), 18+ Chinese dialects/accents ...
  >
  > **Pronunciation Inpainting**: Supports pronunciation inpainting of Chinese Pinyin and English CMU phonemes, providing more controllability and thus suitable for production use.
- В [карточке официальной модели, строки 3–12](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/README.md#L3-L12) в YAML-метаданных явно перечислен `ru`; строки 30–35 повторяют список языков и ограничение pronunciation inpainting китайским пиньинем и английскими CMU-фонемами.
- В [статье CosyVoice 3, §4.2](https://arxiv.org/html/2505.17589#S4.SS2):
  > ... we augment the Chinese and English dataset with seven common languages, including Japanese, Russian, French, German, Spanish, Korean, and Italian ...
- В [§4.4](https://arxiv.org/html/2505.17589#S4.SS4) русский входит в языки мультиязычного набора CV3-Eval; в [§5.5](https://arxiv.org/html/2505.17589#S5.SS5) оценивается pronunciation inpainting только для китайских и английских неоднозначных случаев.

Таким образом, русский — заявленный язык синтеза, но ни README, ни карточка, ни статья не обещают русскую фонетическую разметку, словарь ударений или управление просодией ударения.

## 2. Какой токенизатор и фронтенд реально используются

Цепочка в закреплённом коде:

1. [`cosyvoice/cli/cosyvoice.py:189-207`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/cosyvoice.py#L189-L207): `CosyVoice3` загружает `cosyvoice3.yaml` и переопределяет `qwen_pretrain_path` как `os.path.join(model_dir, 'CosyVoice-BlankEN')`.
2. [`cosyvoice3.yaml:121-127`](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/cosyvoice3.yaml#L121-L127): `get_tokenizer` — это `get_qwen_tokenizer` с `version: cosyvoice3` и `token_path: !ref <qwen_pretrain_path>`. Там же [`строки 23–31`](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/cosyvoice3.yaml#L23-L31) задают `CosyVoice3LM` и `Qwen2Encoder`.
3. [`cosyvoice/tokenizer/tokenizer.py:316-327`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L316-L327): `version == 'cosyvoice3'` возвращает `CosyVoice3Tokenizer`.
4. [`tokenizer.py:241-266`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L241-L266): конструктор вызывает `AutoTokenizer.from_pretrained(token_path)` и `add_special_tokens(special_tokens)`; `encode` возвращает `input_ids` без собственной фонетической обработки.
5. [`CosyVoice-BlankEN/tokenizer_config.json:32-39`](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/CosyVoice-BlankEN/tokenizer_config.json#L32-L39): `tokenizer_class` — `Qwen2Tokenizer`, `unk_token` — `null`; словарь лежит в `vocab.json`, слияния — в `merges.txt`. Это общий байтовый BPE Qwen2, а не русский фонетический алфавит.

Важное уточнение: словарь `LANGUAGES` в [`tokenizer.py:8-107`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L8-L107) (где на строке 16 есть `"ru": "russian"`) относится к отдельным Whisper-совместимым хелперам в том же файле. Путь `CosyVoice3` его не использует; не следует выдавать `<|ru|>` или этот словарь за русский токенизатор CosyVoice3.

### Текстовый нормализатор

[`cosyvoice/cli/frontend.py:127-160`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L127-L160) устроен так:

- при `text_frontend=False` строка возвращается без изменений;
- если в строке одновременно есть `<|` и `|>`, `text_frontend` принудительно отключается (без разбора SSML);
- иначе при установленном `ttsfrd` весь текст уходит в `frd.do_voicegen_frd` (движок инициализирован с `pinyinvg`), без отдельной русской ветки;
- иначе при `wetext` проверяется только `contains_chinese` (диапазон CJK). **Русский попадает в ветку `else`, обозначенную как «en»**: используется `EnNormalizer` из `wetext`, а затем `spell_out_number` с `inflect` и разбиение `split_paragraph(..., "en", ...)`.

То есть отдельного русского G2P/акцентуатора нет. При wetext-фоллбэке отсутствие китайских иероглифов переводит русский текст в англоцентричную ветку; это важно для цифр, пунктуации и любых диакритик при штатном нормализаторе. Поведение `ttsfrd`/`wetext` для U+0301 в этом исследовании не тестировалось.

## 3. Ударения и похожие знаки: что именно подтверждено

### 3.1. Combining acute U+0301 и предкомпонованные буквы

В исходниках CosyVoice3 нет кода, который распознавал бы U+0301 как команду ударения, удалял бы его или сопоставлял русской гласной фонему с ударением. Строки после нормализатора попадают в токенизатор ([`frontend.py:78-87`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L78-L87)), а затем их эмбеддинги подаются в LLM ([`llm/llm.py:474-494`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/llm/llm.py#L474-L494)). Никакого отдельного тензора «ударение» или словаря ударений в коде нет.

**Контрольная проверка только токенизатора.** Официальные `vocab.json`/`merges.txt` и `tokenizer_config.json` загружены через `transformers==4.51.3` (эта версия закреплена в [`requirements.txt:38`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/requirements.txt#L38)); в токенизатор добавлен литерал `special_tokens` из `CosyVoice3Tokenizer` закреплённого коммита. `AutoTokenizer` вернул `Qwen2TokenizerFast` с backend `NFC + ByteLevel BPE`, до добавления специальных токенов длина 151646, после — 151924. Инференс аудио не запускался.

| Вход | Представление | ID токенов |
|---|---|---|
| `замок` | без акута | `[133556, 14746]` |
| `за́мок` | `за` + U+0301 + `мок` | `[126213, 53839, 6442, 14746]` |
| `замо́к` | `замо` + U+0301 + `к` | `[133556, 1456, 53839, 4793]` |
| `му́ка` | `му` + U+0301 + `ка` | `[125469, 53839, 13132]` |
| `мука́` | `мука` + U+0301 | `[125469, 13132, 53839]` |
| `ударе́ние` | акут после `е` | `[35913, 17273, 1504, 53839, 125472]` |
| `cafe` + U+0301 после `e`; `café` | NFC превращает первый вариант во второй | оба `[924, 58858]` |

Во всех проверенных строках декодирование ID возвращало исходную строку (с точностью до NFC). **U+0301 — отдельный обычный BPE-токен с id 53839 в закреплённом словаре**. Он не превращается в специальный токен ударения. Токенизатор не «выбрасывает» знак: он видит дополнительный признак и меняет границы BPE-сегментов. Это доказанный факт уровня фронтенда/токенизатора.

При этом NFC не составляет русские пары «гласная + U+0301» в одну предкомпонованную букву: для всех 10 строчных и 10 прописных русских гласных последовательность осталась двухкодовой. Обычных предкомпонованных ударных русских гласных в словаре нет. Единственный встретившийся в словаре кириллический символ с `ACUTE` в Unicode-имени — U+04F3 «CYRILLIC SMALL LETTER U WITH DOUBLE ACUTE»; это отдельная буква, а не знак русского ударения. Латинские предкомпонованные формы (`á`, `é` и т. п.) — обычные BPE-представления, их ударение также не является отдельной управляющей командой.

**Граница вывода.** Проверка выше показывает транспорт U+0301 до `text_token` при вызове токенизатора напрямую. При штатном `text_frontend=True` строка сначала проходит `ttsfrd`/`wetext`; сохранят ли они акут в каждом случае — не проверено. `text_frontend=False` в коде действительно обходит этот этап. Но **никакой проверки аудио не проводилось**, поэтому нельзя утверждать, что модель интерпретирует U+0301 как перенос русского ударения, и нельзя утверждать обратное как установленный факт. Это гипотеза для A/B-теста, а не функция CosyVoice3.

### 3.2. Апостроф и другие знаки после ударной гласной

Проверенные варианты (`за` + знак + `мок`) дали:

| Знак | Кодовая точка | ID токенов |
|---|---:|---|
| ASCII apostrophe `'` | U+0027 | `[126213, 6, 6442, 14746]` |
| typographic apostrophe `’` | U+2019 | `[126213, 527, 6442, 14746]` |
| modifier letter apostrophe `ʼ` | U+02BC | `[126213, 144803, 6442, 14746]` |
| prime `ʹ` | U+02B9 | `[126213, 145217, 6442, 14746]` |
| spacing acute `´` | U+00B4 | `[126213, 28111, 6442, 14746]` |

Все они — обычные токены пунктуации/символов, не `additional_special_tokens`; их декодирование сохраняет исходный символ. В коде нет ветки, придающей апострофу или spacing acute значение ударения. Английская обработка апострофа в BPE (сокращения вроде `'s`) к русскому ударению отношения не имеет.

### 3.3. SSML и `<phoneme>`

SSML-парсера в официальном CosyVoice3 нет. В [`tokenizer.py:280-307`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L280-L307) перечислены все дополнительные специальные токены; `<phoneme>`, `<emphasis>`, `<say-as>`, `<break>` там отсутствуют. Проверка строки

```text
<phoneme alphabet="ipa" ph="stress">слово</phoneme>
```

дала 17 обычных токенов (`[27, 51701, 3894, 27790, 428, 85150, 1, 1319, 428, 94190, 755, 39936, 127015, 522, 51701, 3894, 29]`) и побайтно восстановила ту же строку. Это литеральный текст для модели, а не инструкция фонетическому фронтенду. Аналогично `<emphasis>` и `<break ...>` токенизируются как обычные символы и слова.

Регистрируются только конкретные литеральные токены `<strong>`, `</strong>`, `<laughter>`, `</laughter>` и т. п. Это не произвольный SSML. Комментарий `# NOTE skip text_frontend when ssml symbol in text` в [`frontend.py:131-135`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L131-L135) относится лишь к проверке `'<|' in text and '|>' in text`: она отключает нормализацию, но не разбирает разметку. Например, `<|endofprompt|>` — настоящий специальный токен CosyVoice3 (id 151646), и его наличие проверяется в [`llm.py:474-479`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/llm/llm.py#L474-L479).

### 3.4. Пиньинь, CMU ARPAbet и инструкции

`CosyVoice3Tokenizer` добавляет ([`tokenizer.py:288-307`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L288-L307)) два фонетических инвентаря:

- **английские CMU-токены**: гласные с цифрами ударения ARPAbet `[AA0]`, `[AA1]`, `[AA2]`, `[IY1]`, ... и согласные `[B]`, `[CH]`, ...; проверка подтвердила, что `[AA1]` — один специальный токен (id 151666);
- **китайский пиньинь**: инициали/финали с тоновыми диакритиками, например `[j]` (id 151797) и `[ǐ]` (id 151913), каждый — один специальный токен.

Среди всех добавленных специальных токенов **нет ни одного с кириллицей** (программная проверка `ADDED_WITH_CYRILLIC = []`). Гипотетический `[д]` разбивается на три обычных токена `[`, `д`, `]` (id 58, 6949, 60), то есть русской фонемной нотации в словаре нет. Цифры и тоновые знаки ARPAbet/пиньиня — принадлежность именно этих английского и китайского инвентарей; переносить их на русское ударение оснований нет. Токен `[accent]` из списка — паралингвистическая метка акцента, а не ударение.

Официальные инструкции также не обещают управление ударением: в [`utils/common.py:28-53`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/utils/common.py#L28-L53) и примерах перечислены диалекты, скорость, громкость, эмоции; карточка модели говорит про languages, dialects, emotions, speed, volume. Фраза в `instruct_text` вроде «поставь ударение на первый слог» не является документированным детерминированным управлением; без эксперимента нельзя утверждать, что она работает.

### 3.5. Что статья говорит о pronunciation inpainting

В [§2.3 статьи](https://arxiv.org/html/2505.17589#S2.SS3) авторы прямо объясняют мотивацию: BPE-модели, работающие с сырым текстом, плохо управляют произношением, поэтому они расширяют словарь и обучают модель на смешанных последовательностях слов и фонем:

> ... we extend CosyVoice 3 to be able to model mixed sequences of words and phonemes with expansion of the vocabulary of tokenizer.
>
> ... by replacing Chinese monophonic characters with pinyin and replacing English monophonic words with phonemes using the CMU pronunciation dictionary.

В [§5.5](https://arxiv.org/html/2505.17589#S5.SS5) оценка проводилась на «challenging cases of Chinese polyphonic characters and English polyphonic words». Русское ударение в эту постановку не входит; цифры correction rate из статьи к нему применять нельзя.

## 4. Подтверждённые обходные пути и границы применимости

| Путь | Что подтверждено первоисточником | Для русского ударения |
|---|---|---|
| Китайский пиньинь в тексте | Официальный пример [`example.py:93-96`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/example.py#L93-L96) вызывает `inference_zero_shot` с текстом `...对报道[j][ǐ]予好评。`; `[j]`, `[ǐ]` — зарегистрированные спецтокены | **Нет**: это китайские слоги/тоны, не русский |
| Английские CMU-токены | README и словарь токенов подтверждают наличие инвентаря; отдельного полного примера в `example.py` нет | **Нет**: английский ARPAbet |
| Текстовая подмена для японского | Официальный комментарий [`example.py:98-101`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/example.py#L98-L101): «for Japanese usage, you must translate it to katakana» | **Нет**: рецепта для русского ударения не опубликовано |
| Сырой U+0301 после гласной + `text_frontend=False` | Код обходит нормализатор; проверка токенизатора подтверждает, что знак доходит до `text_token` как id 53839 | **Только гипотеза для эксперимента**, не подтверждённое управление ударением; нужен аудио-тест |
| Естественно-языковая инструкция | В `instruct_list`/README нет ударения; проверки нет | **Не подтверждено** |
| Русские фонемные токены в квадратных скобках / транслитерация | В словаре их нет; `[д]` не является спецтокеном | **Не работает штатно**; добавление своего инвентаря потребовало бы дообучения — это не готовый обходной путь |
| Замена слова на однозначный синоним | Текстовый вход модели изменится, но официального правила «ударение гарантированно правильно» нет | **Не подтверждено** как управление ударением; максимум инженерная эвристика с прослушиванием |

### Если всё же проверять гипотезу с U+0301

Это не рекомендация как готового решения, а минимальный корректный способ не получить артефакт нормализатора:

1. Поставить **combining acute U+0301** сразу после ударной гласной (в Python — `"му\u0301ка"`, в JSON — `\u0301`). Не путать со spacing acute U+00B4 и апострофом.
2. В официальном API есть параметр `text_frontend` ([`cosyvoice.py:91-106`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/cosyvoice.py#L91-L106)): вызвать `inference_zero_shot(..., text_frontend=False)` (или соответствующий cross-lingual/instruct2 вызов). При `False` [`text_normalize`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L127-L135) не нормализует и не разбивает текст на предложения — разбиение тогда на стороне вызывающего кода.
3. Сравнить на одной модели, голосе и seed три входа: `мука`, `му́ка`, `мука́` (и другие минимальные пары вроде `за́мок`/`замо́к`). Оценивать на слух носителями и, при необходимости, акустически (ударение/редукция гласных), а не только по тексту ASR: распознавание речи может не отражать различие ударения.
4. Считать способ подтверждённым только если аудио устойчиво следует за знаком и воспроизводится; до этого в интерфейсе и документации должно быть написано «управление ударением не поддерживается/не гарантируется».

## 5. Что можно и нельзя утверждать

**Можно утверждать:**

- CosyVoice3 официально заявляет русский среди 9 языков; русский текст проходит через общий Qwen2 byte-level BPE, а не через русский G2P.
- Отдельной русской ветки нормализации нет: при `ttsfrd` весь текст идёт в его `pinyinvg`-режим, а при wetext-фоллбэке не-Chinese текст идёт в `EnNormalizer`/`inflect`-ветку.
- В открытом коде и документации нет русской разметки ударения, SSML-парсера или русских фонемных токенов.
- Токенизатор сохраняет U+0301 и апострофы как обычные токены; U+0301 — отдельный id 53839 в закреплённом словаре.
- Штатный pronunciation inpainting заявлен и реализован токенами только для китайского пиньиня и английского CMU ARPAbet.

**Нельзя утверждать без отдельного эксперимента:**

- что U+0301 (или апостроф, или предкомпонованная латинская буква) «заставляет» CosyVoice3 ставить ударение в русском слове;
- что модель гарантированно игнорирует U+0301 и всегда ошибается на размеченном тексте;
- что U+0301 сохраняется при `text_frontend=True` для всех строк/установленных `ttsfrd` или `wetext`;
- что инструкция в `instruct_text` или замена слова/транслитерация дают надёжное ударение;
- что CMU-токены, цифры ARPAbet или пиньинь применимы к русским фонемам;
- что `<phoneme>`/любой SSML будет исполнен;
- что коррекция 100% из Table 10 статьи относится к русскому ударению.

## 6. Как проверялись факты и ограничения

- Прочитан весь нужный путь исходников закреплённого коммита: `cosyvoice/cli/cosyvoice.py`, `cosyvoice/cli/frontend.py`, `cosyvoice/tokenizer/tokenizer.py`, `cosyvoice/llm/llm.py`, `cosyvoice/utils/frontend_utils.py`, `cosyvoice/utils/common.py`, `example.py`, `requirements.txt`, README; дополнительно — `cosyvoice3.yaml`, `README.md`, `CosyVoice-BlankEN/tokenizer_config.json` из закреплённой ревизии официальной модели HF и статья arXiv:2505.17589v2.
- Токенизатор проверен локально на Python 3.12 с `transformers==4.51.3` (как в `requirements.txt`) на официальных файлах токенизатора. `AutoTokenizer` вернул `Qwen2TokenizerFast`; backend: `NFC` + `ByteLevel BPE`; `ADDED_TOTAL=280` специальных токенов в списке, 278 новых добавлено к базовым 151646, итог 151924; все 38 проверенных строк декодировались обратно без потерь (с учётом NFC).
- В ходе этого исследования **не запускались** загрузка весов `llm.pt`, синтез, прослушивание аудио, сравнение F0/длительностей, ASR-оценка. Поэтому выводы о качестве русского синтеза и о фактическом влиянии U+0301 на ударение не делаются. Отдельная проверка реализации плагина на уже запущенном локальном long-form сервисе описана в §8.
- Поведение `ttsfrd` и `wetext` при акуте отдельно не тестировалось; это внешние по отношению к репозиторию зависимости, хотя `wetext==0.0.4` закреплён в requirements. В отчёте отделены факты токенизатора от поведения штатного нормализатора.

## 7. Основные ссылки на первоисточники

- [README CosyVoice, закреплённый коммит](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/README.md#L15-L20) — языки, pronunciation inpainting.
- [example.py, CosyVoice3](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/example.py#L71-L102) — zero-shot, instruct, hotfix с `[j][ǐ]`, примечание про катакану.
- [cosyvoice/cli/cosyvoice.py](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/cosyvoice.py#L91-L106) — inference API и `text_frontend`; [CosyVoice3](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/cosyvoice.py#L189-L207) — загрузка Qwen tokenizer из `CosyVoice-BlankEN`.
- [cosyvoice/cli/frontend.py](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L127-L160) — `text_normalize`; [`_extract_text_token`](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/cli/frontend.py#L78-L87).
- [cosyvoice/tokenizer/tokenizer.py](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/tokenizer/tokenizer.py#L274-L327) — `CosyVoice3Tokenizer`, `get_qwen_tokenizer`, специальные CMU/пиньинь токены.
- [cosyvoice/llm/llm.py](https://github.com/QwenAudio/CosyVoice/blob/06becc8476ae40d1cb9afe8143e7311e650a301c/cosyvoice/llm/llm.py#L474-L494) — эмбеддинги текста и проверка `<|endofprompt|>`.
- [Официальная модель HF: карточка](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/README.md#L3-L35), [cosyvoice3.yaml](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/cosyvoice3.yaml#L121-L127), [tokenizer_config.json](https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512/blob/29e01c4e8d000f4bcd70751be16fa94bf3d85a18/CosyVoice-BlankEN/tokenizer_config.json#L32-L39).
- [CosyVoice 3 paper, §2.3 Pronunciation Inpainting](https://arxiv.org/html/2505.17589#S2.SS3) и [§5.5](https://arxiv.org/html/2505.17589#S5.SS5) — обучение и оценка inpainting только для китайского пиньиня и английских CMU-фонем.

## 8. Сторонний практический приём сообщества и реализация в плагине

После официального анализа отдельно проверены сторонние источники, на которых основана реализация. Это **не официальная возможность CosyVoice3** и не доказательство корректного русского ударения на слух.

- [README FastCosyVoice](https://github.com/Brakanier/FastCosyVoice/blob/95e51ab826ccd316ce73085f1d3f07e14467de0a/README.md#stress-support) заявляет «Stress support»: `+` перед ударной русской гласной автоматически преобразуется в `U+0301` (`COMBINING ACUTE ACCENT`), а `auto_stress` использует `silero-stress`. Там же сказано, что при знаке ударения в каждом слове результат «работает странно», поэтому рекомендуется отмечать только омографы и слова, которые модель произносит неверно.
- В [исходнике `fastcosyvoice/cosyvoice.py`](https://github.com/Brakanier/FastCosyVoice/blob/95e51ab826ccd316ce73085f1d3f07e14467de0a/fastcosyvoice/cosyvoice.py) видно, что `_process_stress()` вызывает `convert_stress_marks(text)` до передачи текста во фронтенд. Само преобразование определено в [`cosyvoice/utils/frontend_utils.py`](https://github.com/Brakanier/FastCosyVoice/blob/95e51ab826ccd316ce73085f1d3f07e14467de0a/cosyvoice/utils/frontend_utils.py): `+` перед символом из русского набора гласных заменяется на `гласная + U+0301`; функция не утверждает, что официальный CosyVoice3 имеет отдельный ударный токен.
- [Пост автора FastCosyVoice на vc.ru](https://vc.ru/ai/2681383-cosyvoice-tts-podderzhka-udareniy-v-russkom-yazyke) прямо говорит: модель понимает юникод-символ ударения `U+0301`, но явно не обучалась ударениям на русском и генерализировала их по другим языкам; при разметке каждого слова подряд становится хуже, чем без ударений. Рекомендация автора — ставить ударения только в необычных словах, именах собственных и местах, где модель ошибается.

**Что реализовано в плагине.** Для русского текста запрос к языковой модели просит явные ударения именно в форме `гласная + U+0301`. Режим по умолчанию `stressMode: auto` следует рекомендации FastCosyVoice и отмечает только потенциально проблемные слова; `all` требует ударение в каждом многосложном слове, `off` отключает просьбу. Host нормализует `+`-нотацию, `U+0341`, пробельные акуты `´`/`ʹ`, неверный порядок знака и повторные/недопустимые знаки к `U+0301`, сохраняет знак при очистке Markdown и отправляет его в `tts_text`.

**Что проверено в репозитории.** Офлайн-тесты проверяют запрос, очистку, нормализацию и форму поля `tts_text`. Интеграционный тест `routes-selftest.mjs` с живым локальным long-form сервисом (`/longform/options` сообщает `is_cosyvoice3: true`) передал текст с `U+0301` и `+`-нотацией, получил от сервиса сегменты с сохранённым знаком в событии `segment` и PCM до `done`. Это подтверждает доставку знака и работоспособность запроса, но **не** оценивает, правильно ли синтезатор перенёс ударение: прослушивание, ASR-оценка и сравнение акустики не выполнялись. Для окончательного вывода нужен A/B-тест на одном голосе и seed на минимальных парах вроде `му́ка`/`мука́`.
