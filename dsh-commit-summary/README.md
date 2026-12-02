# Commit summary

Adds one tool, `commit_summary`, that turns the current session into a single
Russian line short enough to be a git commit subject.

Ask in chat — «дай описание для коммита», «сделай заголовок коммита», "give me a
commit message" — and the agent calls the tool. The line always comes back in
Russian, whatever language the conversation uses.

## What the tool reads

Only the live session log of the calling agent:

- the user's prompts, in order;
- the files the session wrote, edited, deleted, moved or patched;
- the last assistant result.

It reads no workspace files, no network, and no other sessions. That digest is
the only input.

Files changed inside a shell command (`pwsh`, `bash`, `node -e`) are not
tracked: detection works on the write/edit/delete/move tool calls, so a
shell-only session falls back to the prompt-based line.

## How the line is produced

The digest above goes to the current model through the normal LLM service as an
auxiliary request — one extra model call that is not part of the conversation.
The call is prepared with the least reasoning effort the route supports and a
1024-token output cap, so a reasoning model cannot spend the whole budget on
thinking and return an empty line. The answer is normalized to one line, its
fences, bold, quotes and lead-ins removed, and cut at the requested length.

When the route is unavailable, the request fails, or the model answers without
Russian text, the tool still answers with a short Russian line compiled locally
(`<area>: правки в N файлах`, or `Изменений нет`) and says why in a separate
second block of the result. The first block stays copy-ready for git.

## Tool arguments

| Argument | Meaning |
|---|---|
| `maxLength` | Maximum characters in the line; default 72, clamped to 24–200 |
| `focus` | Optional hint about what to emphasize, such as a module name |

## Configuration

The plugin declares no typed Config schema, so these keys are read from the
plugin row's `config` and every invalid value falls back to its default:

```yaml
- insert:
    - id: commit-summary
      name: '@local/dsh-commit-summary'
      config:
        maxLength: 72        # default subject length
        timeoutMs: 30000     # auxiliary request deadline, at most 60000
        provider: deepseek   # explicit route; must be paired with model
        model: deepseek-chat
        useModel: true       # false = always use the local fallback
```

Without `provider`/`model` the plugin uses the calling agent's current model
selection, then the deployment's default model.

## Limitations

- The wording is a model request: it costs tokens and needs a configured,
  reachable provider. The fallback is grammatical but blunt.
- The summary covers the whole session, not the uncommitted diff; use git for
  the file list.
- An auxiliary request is not logged as a session event, so it does not appear
  in the transcript; only its result does, as the tool result.

## Development

`node selftest.mjs` runs the host half against a fake context, session log and
LLM stream, including the fallback, formatting cleanup and the prepared-call
path.
