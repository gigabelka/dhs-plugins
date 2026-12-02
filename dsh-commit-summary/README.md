# Commit summary

Turns the current session into a single Russian line short enough to be a git
commit subject — **only when a person asks for it**.

Two manual entry points, one implementation:

- **Sidebar panel.** The plugin adds an entry to the left sidebar. Its page
  shows the working directory of the session it will describe, a
  **Составить описание** button, and the copy-ready result. The session is fixed
  when the page opens, so a result never ends up labelled with another folder.
- **Slash command.** Type `/commit-summary` in the chat. Text after the name is
  passed as a focus hint: `/commit-summary обрати внимание на плагин`.

The model gets **no tool** for this and cannot invoke it. The command runs as a
human command, so its result is a command row in the chat, not a model message.

## What is read

Only the live session log of the receiving session:

- the user's prompts, in order;
- the files the session wrote, edited, deleted, moved or patched;
- the last assistant result.

No workspace-file reads, no network reads, no other sessions. That digest is
the only input.

Files changed inside a shell command (`pwsh`, `bash`, `node -e`) are not
tracked: detection works on the write/edit/delete/move tool calls, so a
shell-only session falls back to the prompt-based line.

## How the line is produced

The digest goes to the current model through the normal LLM service as an
auxiliary request — one extra model call that is not part of the conversation.
The call is prepared with the least reasoning effort the route supports and a
1024-token output cap, so a reasoning model cannot spend the whole budget on
thinking and return an empty line. The answer is normalized to one line, its
fences, bold, quotes and lead-ins removed, and cut at the configured length.

When the route is unavailable, the request fails, or the model answers without
Russian text, the command still returns a short Russian line compiled locally
(`<area>: правки в N файлах`, or `Изменений нет`) and puts the reason on a
second line, so the first line stays copy-ready for git.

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

Without `provider`/`model` the plugin uses the receiving session's current model
selection, then the deployment's default model.

## How it is built

- `index.js` (Host) registers the `commit-summary` command and owns the session
  digest, the auxiliary model request and the local fallback.
- `client.js` (Web) adds the sidebar entry and the main page. The button calls
  the same command through the shipped `commands` Remote
  (`execute(sessionId, '/commit-summary', [], signal)`), exactly as typing it
  does — there is no separate UI-only code path.

## Limitations

- The wording is a model request: it costs tokens and needs a configured,
  reachable provider. The fallback is grammatical but blunt.
- The summary covers the whole session, not the uncommitted diff; use git for
  the file list.
- A command run is logged as command lifecycle events, not as a model message:
  the line is never sent to the model as conversation history. The auxiliary
  request itself does cost tokens (see above), and returning to the chat may
  show the run as a command row.
- The panel describes the session that was open when its page opened; if you
  switch to another session, reopen the panel to describe the new one.
- No typed `Config` schema: invalid row config falls back silently.

## Development

Two runnable checks, no build step:

- `node selftest.mjs` — the host half against a fake context, session log and LLM
  stream: 13 checks covering command registration, model wording, fallback,
  formatting cleanup, the prepared-call path, an unreadable log and the
  truncation edges. The fake context has no `tools` service, so the test also
  proves the host half registers no model tool.
- `node client-selftest.mjs` — the browser half against a stub module loader and
  hook store: 9 checks covering sidebar and page registration, the exact
  `commands.execute(sessionId, '/commit-summary', [], signal)` call, the
  copy-ready result, error and lost-permission rendering, the frozen session,
  the clipboard fallback and the disabled state without a session.

Both files are development-only and stay out of the packaged `files`.
