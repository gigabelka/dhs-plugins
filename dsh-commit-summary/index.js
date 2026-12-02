/**
 * Commit summary — host half.
 *
 * Registers one tool, `commit_summary`, that answers the question "что было
 * сделано в этой сессии?" as a single Russian line short enough to be a git
 * commit subject.
 *
 * The tool reads the live session log through the calling agent — human
 * prompts, the files the session wrote or edited, and the last assistant
 * result — and asks the configured model for the wording. The model request is
 * auxiliary: it is not part of the conversation. When no model route is
 * available, or the request fails, the tool answers with a short deterministic
 * Russian line instead of an error, so a commit message is always available.
 *
 * @module @local/dsh-commit-summary
 */

/** Services this host half cannot work without. */
export const inject = ['tools']

/** Tool name as the model sees it. */
const TOOL_NAME = 'commit_summary'
/** Default subject length; the usual git convention for a commit subject. */
const DEFAULT_MAX_LENGTH = 72
/** Tool-level deadline, enforced by the tool registry. */
const TOOL_TIMEOUT_MS = 60_000
/** Auxiliary request deadline inside the tool. */
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000
/** Output-token cap for the auxiliary request. Reasoning models spend part of
 * it on thinking, so a one-line answer still needs headroom. */
const OUTPUT_TOKENS = 1024
/** Caps for the digest built from the session log. */
const MAX_DIGEST_CHARS = 6000
const MAX_PROMPT_CHARS = 400
const MAX_RESULT_CHARS = 800
const MAX_FILES = 12
const MAX_PROMPT_HEAD = 5
const MAX_PROMPT_TAIL = 3
/** Tool names whose arguments name a file the session changed. */
const WRITES_FILES = new Set([
  'write',
  'edit',
  'multi_edit',
  'apply_patch',
  'delete',
  'move',
  'rename',
  'str_replace_editor',
])

/**
 * Resolve the row config into a complete option set. The bundle declares no
 * Config schema, so every field is optional and unknown fields are ignored.
 *
 * @param {unknown} config - the Loader row config.
 * @returns {{maxLength: number, provider?: string, model?: string, timeoutMs: number, useModel: boolean}}
 */
function normalizeOptions(config) {
  const raw = config !== null && typeof config === 'object' ? config : {}
  const provider = typeof raw.provider === 'string' && raw.provider.trim().length > 0
    ? raw.provider.trim()
    : undefined
  const model = typeof raw.model === 'string' && raw.model.trim().length > 0
    ? raw.model.trim()
    : undefined
  return {
    maxLength: clampLength(raw.maxLength, DEFAULT_MAX_LENGTH),
    provider: provider !== undefined && model !== undefined ? provider : undefined,
    model: provider !== undefined && model !== undefined ? model : undefined,
    timeoutMs: Number.isFinite(raw.timeoutMs) && raw.timeoutMs >= 1000
      ? Math.min(Math.trunc(raw.timeoutMs), TOOL_TIMEOUT_MS)
      : DEFAULT_REQUEST_TIMEOUT_MS,
    useModel: raw.useModel !== false,
  }
}

/**
 * Keep a requested length inside the range a commit subject can use.
 *
 * @param {unknown} value - requested length.
 * @param {number} fallback - length used when the request is not a number.
 * @returns {number} a length between 24 and 200.
 */
function clampLength(value, fallback) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(Math.max(Math.trunc(numeric), 24), 200)
}

/**
 * Collapse whitespace and cap one line of text.
 *
 * @param {unknown} value - raw text.
 * @param {number} limit - maximum characters.
 * @returns {string} one bounded line, or an empty string.
 */
function oneLine(value, limit) {
  if (typeof value !== 'string') return ''
  const collapsed = value.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= limit) return collapsed
  return `${collapsed.slice(0, limit - 1).trimEnd()}…`
}

/**
 * Join the text blocks of one message.
 *
 * @param {unknown} content - message content blocks.
 * @returns {string} the joined text, or an empty string.
 */
function textOf(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n').trim()
}

/**
 * Shorten one path for the digest: keep the last two segments.
 *
 * @param {string} path - an absolute or relative path.
 * @returns {string} a readable path fragment.
 */
function shortPath(path) {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '')
  const parts = normalized.split('/').filter((part) => part.length > 0)
  if (parts.length <= 2) return normalized
  return parts.slice(-2).join('/')
}

/**
 * Record the files one tool call changed.
 *
 * @param {Set<string>} files - accumulator of changed paths.
 * @param {{name?: unknown, arguments?: unknown}} block - the tool-call block.
 * @returns {void}
 */
function rememberFiles(files, block) {
  if (typeof block.name !== 'string' || !WRITES_FILES.has(block.name)) return
  let args = block.arguments
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args)
    } catch {
      return
    }
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return
  const candidates = block.name === 'move' || block.name === 'rename'
    ? [args.to, args.toPath, args.destination]
    : [args.path, args.file_path, args.filePath, args.file]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate.trim().length === 0) continue
    files.add(shortPath(candidate.trim()))
  }
}

/**
 * Read the session log into the facts a commit summary needs.
 *
 * @param {import('@deepseek-ai/dsh-session').Session} session - the live session.
 * @returns {{prompts: string[], files: string[], fileCount: number, area?: string, lastResult: string, toolCalls: number}} the facts.
 */
function readFacts(session) {
  let messages = []
  try {
    messages = session.deriveMessages()
  } catch {
    messages = []
  }
  const prompts = []
  const otherPrompts = []
  const files = new Set()
  let lastResult = ''
  let toolCalls = 0
  for (const message of messages) {
    if (message === null || typeof message !== 'object') continue
    const content = message.content
    if (message.role === 'user') {
      const text = textOf(content)
      if (text.length === 0) continue
      if (message.source !== null && typeof message.source === 'object' && message.source.kind === 'user') {
        prompts.push(text)
      } else {
        otherPrompts.push(text)
      }
      continue
    }
    if (message.role !== 'assistant') continue
    const text = textOf(content)
    if (text.length > 0) lastResult = text
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block === null || typeof block !== 'object' || block.type !== 'tool-call') continue
      toolCalls += 1
      rememberFiles(files, block)
    }
  }
  const changed = [...files]
  return {
    prompts: prompts.length > 0 ? prompts : otherPrompts,
    files: changed.slice(0, MAX_FILES),
    fileCount: changed.length,
    area: commonArea(changed),
    lastResult,
    toolCalls,
  }
}

/**
 * Build the Russian digest the model receives.
 *
 * @param {{prompts: string[], files: string[], fileCount: number, lastResult: string, toolCalls: number}} facts - session facts.
 * @returns {string} a bounded plain-text digest.
 */
function buildDigest(facts) {
  const lines = []
  lines.push(`Запросов пользователя: ${facts.prompts.length}. Вызовов инструментов: ${facts.toolCalls}. Изменённых файлов: ${facts.fileCount}.`)
  if (facts.prompts.length > 0) {
    const head = facts.prompts.slice(0, MAX_PROMPT_HEAD)
    const tail = facts.prompts.length > MAX_PROMPT_HEAD + MAX_PROMPT_TAIL
      ? facts.prompts.slice(-MAX_PROMPT_TAIL)
      : facts.prompts.slice(MAX_PROMPT_HEAD)
    lines.push('Запросы пользователя по порядку:')
    head.forEach((prompt, index) => {
      lines.push(`${index + 1}. ${oneLine(prompt, MAX_PROMPT_CHARS)}`)
    })
    if (tail.length > 0 && facts.prompts.length > MAX_PROMPT_HEAD + MAX_PROMPT_TAIL) {
      lines.push('…')
      tail.forEach((prompt) => {
        lines.push(`- ${oneLine(prompt, MAX_PROMPT_CHARS)}`)
      })
    } else {
      tail.forEach((prompt, index) => {
        lines.push(`${head.length + index + 1}. ${oneLine(prompt, MAX_PROMPT_CHARS)}`)
      })
    }
  }
  if (facts.fileCount > 0) {
    const rest = facts.fileCount - facts.files.length
    const shown = rest > 0 ? `${facts.files.join(', ')} и ещё ${rest}` : facts.files.join(', ')
    lines.push(`Изменённые файлы (${facts.fileCount}): ${shown}.`)
  }
  if (facts.lastResult.length > 0) {
    lines.push('Последний итог ассистента:')
    lines.push(oneLine(facts.lastResult, MAX_RESULT_CHARS))
  }
  if (facts.prompts.length === 0 && facts.files.length === 0 && facts.lastResult.length === 0) {
    lines.push('Журнал пуст: запросов, правок и итогов в сессии нет.')
  }
  const digest = lines.join('\n')
  if (digest.length <= MAX_DIGEST_CHARS) return digest
  return `${digest.slice(0, MAX_DIGEST_CHARS - 1).trimEnd()}…`
}

/**
 * Compose the auxiliary request.
 *
 * @param {string} digest - the session digest.
 * @param {number} maxLength - subject length limit.
 * @returns {{system: string, user: string}} the request text.
 */
function composeRequest(digest, maxLength) {
  const system = [
    'Ты пишешь заголовок коммита на русском языке по журналу рабочей сессии.',
    'Ответ — ровно одна строка, без кавычек, без списков, без точки в конце',
    'и без префиксов вроде «Коммит:» или «Описание:».',
    'Форма — глагол в прошедшем времени: что сделано (например, «Добавлен плагин описания сессии для коммитов»).',
    'Опирайся только на факты из журнала; не выдумывай файлы, функции и причины.',
    'Назови одно-два ключевых изменения и, если это уместно, один модуль.',
    `Если журнал пуст или правок не было, ответь: «Изменений нет».`,
  ].join(' ')
  const user = [
    `Длина: не более ${maxLength} символов, лучше уложиться в ${Math.max(24, Math.floor(maxLength * 0.85))} символов.`,
    'Язык: русский.',
    'Ответ: одна строка.',
    '',
    'Журнал сессии:',
    digest,
  ].join('\n')
  return { system, user }
}

/**
 * Resolve the model route for the auxiliary request.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {unknown} agent - the calling agent, when there is one.
 * @param {{provider?: string, model?: string}} options - resolved options.
 * @returns {{provider: string, model: string} | undefined} the route, or undefined.
 */
function resolveRoute(ctx, agent, options) {
  if (options.provider !== undefined && options.model !== undefined) {
    return { provider: options.provider, model: options.model }
  }
  const candidates = []
  try {
    const model = agent !== null && typeof agent === 'object' ? agent.model : undefined
    if (typeof model?.current === 'function') candidates.push(model.current())
  } catch {
    // A resumable agent without a model service simply offers no route.
  }
  try {
    if (typeof ctx.get === 'function') {
      const defaults = ctx.get('agentDefaultModel')
      if (typeof defaults?.currentSelection === 'function') candidates.push(defaults.currentSelection())
    }
  } catch {
    // An unloaded default-model service offers no route.
  }
  for (const candidate of candidates) {
    if (candidate === null || typeof candidate !== 'object') continue
    if (typeof candidate.provider === 'string' && candidate.provider.length > 0
      && typeof candidate.model === 'string' && candidate.model.length > 0) {
      return { provider: candidate.provider, model: candidate.model }
    }
  }
  return undefined
}

/**
 * Create a cancellation signal that ends after a deadline or when the caller cancels.
 *
 * @param {AbortSignal} signal - the tool's signal.
 * @param {number} timeoutMs - the deadline in milliseconds.
 * @returns {{signal: AbortSignal, dispose: () => void}} the derived signal and its cleanup.
 */
function withDeadline(signal, timeoutMs) {
  const controller = new AbortController()
  const relay = () => controller.abort(signal.reason)
  if (signal.aborted) controller.abort(signal.reason)
  else signal.addEventListener('abort', relay, { once: true })
  const timer = setTimeout(() => controller.abort(new Error('превышено время ожидания модели')), timeoutMs)
  if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer)
      signal.removeEventListener('abort', relay)
    },
  }
}

/**
 * Ask the model for one Russian line.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {{provider: string, model: string}} route - the model route.
 * @param {{system: string, user: string}} request - request text.
 * @param {number} timeoutMs - request deadline.
 * @param {AbortSignal} signal - the tool's signal.
 * @returns {Promise<{text: string}>} the raw model text.
 * @throws {Error} when no LLM service exists, the stream fails, or it is aborted.
 */
async function askModel(ctx, route, request, timeoutMs, signal) {
  const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined
  if (llm === undefined || llm === null
    || (typeof llm.stream !== 'function' && typeof llm.prepareCall !== 'function')) {
    throw new Error('служба языковых моделей недоступна')
  }
  const deadline = withDeadline(signal, timeoutMs)
  const parts = []
  const blockTexts = new Map()
  let finish
  try {
    const messages = [{ role: 'user', content: [{ type: 'text', text: request.user }] }]
    let stream
    if (typeof llm.prepareCall === 'function') {
      // Reasoning models spend the output budget on thinking; prepare the call
      // with the least reasoning effort the route supports so the visible line
      // is not cut off by the token cap.
      const call = await llm.prepareCall(
        { provider: route.provider, model: route.model, maxTokens: OUTPUT_TOKENS },
        deadline.signal,
        (controls, modelInfo) => {
          const least = modelInfo?.reasoning?.efforts?.[0]?.id
          return typeof least === 'string' && least.length > 0
            ? { ...controls, reasoningEffort: least }
            : controls
        },
      )
      stream = call.stream({ ...call.config, system: request.system, messages, signal: deadline.signal })
    } else {
      stream = llm.stream({
        provider: route.provider,
        model: route.model,
        maxTokens: OUTPUT_TOKENS,
        system: request.system,
        messages,
        signal: deadline.signal,
      })
    }
    for await (const chunk of stream) {
      if (chunk === null || typeof chunk !== 'object') continue
      if (chunk.type === 'text-delta' && typeof chunk.text === 'string') parts.push(chunk.text)
      else if (chunk.type === 'block-end') {
        const block = chunk.block
        if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
          blockTexts.set(chunk.index, block.text)
        }
      } else if (chunk.type === 'finish') finish = chunk.reason
    }
  } finally {
    deadline.dispose()
  }
  if (finish !== undefined && finish !== null && typeof finish === 'object'
    && (finish.kind === 'error' || finish.kind === 'aborted')) {
    const message = finish.failure !== null && typeof finish.failure === 'object' && typeof finish.failure.message === 'string'
      ? finish.failure.message
      : 'запрос к модели завершился ошибкой'
    throw new Error(message)
  }
  // Adapters that do not stream deltas deliver the whole text in `block-end`.
  const text = parts.length > 0 ? parts.join('') : [...blockTexts.values()].join('')
  return { text }
}

/**
 * Turn the raw model answer into one bounded Russian line.
 *
 * Models wrap the line in fences, bold, quotes, or a short lead-in, and often
 * preface it with an English or meta sentence. The first line that actually
 * carries Russian text is the answer; fences and formatting are removed first.
 *
 * @param {string} raw - the model text.
 * @param {number} maxLength - subject length limit.
 * @returns {string} the cleaned line, possibly empty.
 */
function cleanSummary(raw, maxLength) {
  const candidates = String(raw)
    .replace(/\r/g, '')
    .split('\n')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  let firstSeen = ''
  let text = ''
  for (const candidate of candidates) {
    const cleaned = cleanLine(candidate)
    if (cleaned.length === 0) continue
    if (firstSeen.length === 0) firstSeen = cleaned
    if (/[а-яё]/iu.test(cleaned)) {
      text = cleaned
      break
    }
  }
  if (text.length === 0) text = firstSeen
  if (text.length === 0) return ''
  if (text.length <= maxLength) return text
  const cut = text.slice(0, maxLength - 1)
  const space = cut.lastIndexOf(' ')
  let head = space > maxLength * 0.6 ? cut.slice(0, space) : cut
  head = head.replace(/[.;,:]+$/u, '').trim()
  // Do not leave a dangling preposition or conjunction before the ellipsis.
  head = head
    .replace(/\s+(?:для|по|в|во|на|с|со|к|ко|из|от|до|при|без|под|над|за|о|об|и|или|а|но)$/iu, '')
    .replace(/[.;,:]+$/u, '')
    .trim()
  return `${head}…`
}

/** Matches a lead-in such as `Описание коммита:` or `Commit message:`. */
const LEAD_IN = /^(?:вот\s+)?(?:ваш[а-яё]*\s+)?(?:описание|комментарий|коммит|сообщение(?:\s+коммита)?|заголовок(?:\s+коммита)?|subject|commit(?:\s+message)?|summary)\s*(?:коммита|сессии)?\s*[:—–-]\s*/iu

/**
 * Remove one line's formatting: fences, bullets, bold, labels, quotes and a
 * trailing period.
 *
 * @param {string} line - one raw line.
 * @returns {string} the formatted-out line.
 */
function cleanLine(line) {
  let text = line
    .replace(/^```[a-z]*\s*/iu, '')
    .replace(/```\s*$/u, '')
    .replace(/^[-*•]\s+/u, '')
    .replace(/^\d+[.)]\s+/u, '')
    .replace(/\*\*(.+?)\*\*/gu, '$1')
    .replace(/`([^`]+)`/gu, '$1')
    .trim()
  for (let pass = 0; pass < 3; pass += 1) {
    text = text
      .replace(LEAD_IN, '')
      .replace(/[.;,\s]+$/u, '')
      .replace(/^["«„“']([\s\S]*)["»“”']$/u, '$1')
      .trim()
  }
  return text.replace(/\s+/gu, ' ')
}

/**
 * Count a Russian plural form for a number.
 *
 * @param {number} count - the count.
 * @param {[string, string, string]} forms - one, few, many forms.
 * @returns {string} the matching form.
 */
function plural(count, forms) {
  const mod100 = count % 100
  const mod10 = count % 10
  if (mod100 >= 11 && mod100 <= 14) return forms[2]
  if (mod10 === 1) return forms[0]
  if (mod10 >= 2 && mod10 <= 4) return forms[1]
  return forms[2]
}

/**
 * Find the one leading directory every changed file shares.
 *
 * @param {string[]} files - shortened paths from the session.
 * @returns {string | undefined} the shared top-level segment, or undefined.
 */
function commonArea(files) {
  if (files.length < 2) return undefined
  const segments = files.map((file) => file.split('/'))
  if (segments.some((parts) => parts.length < 2)) return undefined
  const first = segments[0][0]
  return segments.every((parts) => parts[0] === first) ? first : undefined
}

/**
 * Build the deterministic Russian line used when no model answer is available.
 *
 * The line names the area and the real number of changed files instead of
 * pasting paths that a 72-character subject cannot hold.
 *
 * @param {{prompts: string[], files: string[], fileCount: number, area?: string}} facts - session facts.
 * @param {number} maxLength - subject length limit.
 * @returns {string} one bounded Russian line.
 */
function heuristicSummary(facts, maxLength) {
  if (facts.fileCount > 0) {
    const count = facts.fileCount
    const word = plural(count, ['файле', 'файлах', 'файлах'])
    const line = facts.area === undefined ? `Правки в ${count} ${word}` : `${facts.area}: правки в ${count} ${word}`
    return cleanSummary(line, maxLength)
  }
  if (facts.prompts.length > 0) {
    return cleanSummary(`Работа в ${facts.prompts.length} ${plural(facts.prompts.length, ['запросе', 'запросах', 'запросах'])} без изменений файлов`, maxLength)
  }
  return 'Изменений нет'
}

/**
 * Build the tool result for one call.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {ReturnType<typeof normalizeOptions>} options - resolved options.
 * @param {unknown} agent - the calling agent.
 * @param {{maxLength?: unknown, focus?: unknown}} args - tool arguments.
 * @param {AbortSignal} signal - the tool signal.
 * @returns {Promise<{summary: string, source: 'model' | 'heuristic', files: string[], fileCount: number, note?: string}>} the result.
 */
async function summarize(ctx, options, agent, args, signal) {
  const session = agent !== null && typeof agent === 'object' ? agent.session : undefined
  if (session === undefined || session === null || typeof session.deriveMessages !== 'function') {
    throw new Error('commit_summary: нет активной сессии, по которой можно составить описание')
  }
  const maxLength = clampLength(args?.maxLength, options.maxLength)
  const focus = oneLine(args?.focus, 160)
  const facts = readFacts(session)
  const digest = buildDigest(facts)
  const request = composeRequest(digest, maxLength)
  if (focus.length > 0) request.user = `${request.user}\n\nНа что обратить внимание: ${focus}.`
  const fallback = (note) => ({
    summary: heuristicSummary(facts, maxLength),
    source: 'heuristic',
    files: facts.files,
    fileCount: facts.fileCount,
    note,
  })
  if (options.useModel === false) return fallback('Обращение к модели отключено в настройках плагина; показана эвристика.')
  const route = resolveRoute(ctx, agent, options)
  if (route === undefined) return fallback('Маршрут модели не определён; показана эвристика.')
  try {
    const answer = await askModel(ctx, route, request, options.timeoutMs, signal)
    const summary = cleanSummary(answer.text, maxLength)
    if (summary.length > 0 && /[а-яё]/iu.test(summary)) {
      return { summary, source: 'model', files: facts.files, fileCount: facts.fileCount }
    }
    return fallback(answer.text.trim().length === 0
      ? 'Модель не вернула текст; показана эвристика.'
      : 'Модель ответила не по-русски; показана эвристика.')
  } catch (error) {
    return fallback(`Модель недоступна: ${oneLine(error instanceof Error ? error.message : String(error), 200)}`)
  }
}

/**
 * Create the tool definition.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 * @param {ReturnType<typeof normalizeOptions>} options - resolved options.
 * @returns {object} the tool definition.
 */
function createDefinition(ctx, options) {
  return {
    name: TOOL_NAME,
    description: [
      'Describe what this session did as ONE very short Russian line suitable as a git commit subject.',
      'Reads the live session log: the user\'s prompts, the files the session wrote or edited, and the last result.',
      'Use it only for a commit subject for this session\'s work, not for a general summary, a PR description, or reviewing a commit or diff.',
      'The line is always Russian. Present it verbatim as the first line of your reply; do not put it in a code fence or wrap it in a sentence.',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        maxLength: {
          type: 'integer',
          description: `Maximum characters in the line; defaults to ${options.maxLength}.`,
          minimum: 24,
          maximum: 200,
        },
        focus: {
          type: 'string',
          description: 'Optional hint about what to emphasize, such as a module or a change the user cares about.',
        },
      },
      additionalProperties: false,
    },
    timeoutMs: TOOL_TIMEOUT_MS,
    output: {
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'The Russian line to use as the commit subject.' },
          source: { type: 'string', enum: ['model', 'heuristic'], description: 'Whether the wording came from the model or the local fallback.' },
          files: { type: 'array', items: { type: 'string' }, description: 'Files the session changed, up to a display cap.' },
          fileCount: { type: 'integer', description: 'How many files the session changed in total.' },
          note: { type: 'string', description: 'Why the fallback was used, when it was.' },
        },
        required: ['summary', 'source'],
        additionalProperties: false,
      },
      render(args, value) {
        const summary = value !== null && typeof value === 'object' && typeof value.summary === 'string'
          ? value.summary
          : ''
        const note = value !== null && typeof value === 'object' && typeof value.note === 'string'
          ? value.note
          : ''
        const blocks = []
        if (summary.length > 0) blocks.push({ type: 'text', text: summary })
        if (note.length > 0) blocks.push({ type: 'text', text: `(${note})` })
        return blocks.length > 0 ? blocks : [{ type: 'text', text: '' }]
      },
    },
    /**
     * Run one summary request against the calling agent's session.
     *
     * @param {{maxLength?: unknown, focus?: unknown}} args - tool arguments.
     * @param {import('@deepseek-ai/dsh-tools').ToolRunContext} exec - run context.
     * @returns {Promise<object>} the summary result.
     */
    async execute(args, exec) {
      let agent = exec.agent
      if (agent === undefined || agent === null) {
        const agents = typeof ctx.get === 'function' ? ctx.get('agents') : undefined
        if (typeof agents?.currentInitiator === 'function') agent = agents.currentInitiator()
      }
      return summarize(ctx, options, agent, args, exec.signal)
    },
  }
}

/**
 * Host plugin entry: register the commit-summary tool.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx - the plugin context.
 * @param {unknown} config - the Loader row config.
 * @returns {void}
 */
export function apply(ctx, config) {
  const options = normalizeOptions(config)
  ctx.effect(() => ctx.tools.register(createDefinition(ctx, options)), 'commit-summary: tool')
}
