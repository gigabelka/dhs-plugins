/**
 * Obsidian knowledge base — host half.
 *
 * Declares two read-only tools for the agent:
 *
 * - `kb_search` ranks Markdown notes of the user's Obsidian vault by relevance;
 * - `kb_read` returns a line window of one note found by `kb_search`.
 *
 * The user chooses the active source from the composer tool row (client half).
 * That choice is stored per Session in this process and is persisted to a
 * small JSON file. Tools always honour it: `all` searches every discovered
 * vault, a source id limits both tools to that vault, and `off` disables them.
 *
 * Only files below the configured vault root are indexed. Request paths are
 * looked up in that index rather than joined to the filesystem, so a model
 * cannot read arbitrary files through `kb_read`.
 *
 * @module @local/dsh-obsidian-kb
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'

export const inject = ['tools', 'webServer']

export const API_PREFIX = '/api/dsh-obsidian-kb'
export const STATE_PATH = `${API_PREFIX}/state`
export const SELECT_PATH = `${API_PREFIX}/select`

const DEFAULT_VAULT_ROOT = 'C:\\MyProjects\\obsidian\\obsidian'
const MAX_RESULTS_LIMIT = 10
const MAX_READ_LINES_LIMIT = 400
const MAX_READ_CHARS = 16000
const MAX_QUERY_LENGTH = 400
const MAX_SESSION_ID_LENGTH = 200

const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash'])

const STOP_WORDS = new Set([
  'что', 'как', 'это', 'такое', 'про', 'для', 'или', 'при', 'если', 'чем', 'тем', 'чтобы', 'где', 'когда',
  'какой', 'какая', 'какие', 'почему', 'зачем', 'можно', 'нужно', 'ли', 'же', 'бы', 'не', 'на', 'в', 'с', 'по',
  'от', 'до', 'из', 'у', 'о', 'об', 'за', 'под', 'над', 'а', 'и', 'но', 'да', 'нет', 'есть', 'расскажи',
  'покажи', 'объясни', 'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'what', 'how', 'why',
  'when', 'where', 'which', 'who', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'to', 'of', 'in', 'on',
  'by', 'an', 'or', 'it', 'its', 'as', 'at', 'can', 'could', 'should', 'would', 'do', 'does', 'did', 'about',
  'tell', 'me', 'please',
])

const WORD_RE = /[\p{L}\p{N}]+/gu
const SPECIAL_RE = /(?:[a-z0-9]+(?:[#+]{1,2}|\.[a-z]{2,3}))|(?:\.(?:net|js|ts))/g

const RU_SUFFIXES = [
  'иями', 'ями', 'ами', 'ией', 'иях', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ение', 'ения', 'ению',
  'ении', 'ением', 'остью', 'ость', 'ости', 'ать', 'ять', 'ить', 'еть', 'ешь', 'ишь', 'ует', 'юет', 'ают',
  'яют', 'ится', 'ться', 'тся', 'ей', 'ий', 'ый', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ов',
  'ев', 'ам', 'ям', 'ах', 'ях', 'ом', 'ем', 'ум', 'юм', 'а', 'я', 'ы', 'и', 'у', 'ю', 'е', 'о', 'ь', 'ие',
].sort((left, right) => right.length - left.length)

/** A validation or lookup failure with a stable code. */
export class KbError extends Error {
  /**
   * @param {string} code - machine-readable failure code.
   * @param {string} message - user-readable explanation.
   * @param {number} httpStatus - HTTP status for the local endpoint.
   */
  constructor(code, message, httpStatus = 400) {
    super(message)
    this.name = 'KbError'
    this.code = code
    this.httpStatus = httpStatus
  }
}

/** @param {string} value @returns {string} lower-case text with a canonical ё. */
export function normalizeText(value) {
  return String(value).normalize('NFC').toLowerCase().replace(/ё/g, 'е')
}

/** @param {string} word @returns {string} a short, conservative stem. */
export function stemWord(word) {
  if (word.length <= 3) return word
  if (/^[a-z0-9]+$/.test(word)) {
    if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
    if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1)
    return word
  }
  for (const suffix of RU_SUFFIXES) {
    if (word.length - suffix.length >= 3 && word.endsWith(suffix)) return word.slice(0, -suffix.length)
  }
  return word
}

/**
 * Split a free-form query into searchable terms. Symbols that carry meaning
 * (c#, c++, .net, .js) are kept whole instead of being reduced to a word.
 * @param {string} query - user or model query.
 * @returns {string[]} unique normalized terms.
 */
export function queryTerms(query) {
  const normalized = normalizeText(query).replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH)
  if (normalized === '') return []
  const special = []
  const spans = []
  for (const match of normalized.matchAll(SPECIAL_RE)) {
    const start = match.index ?? 0
    spans.push([start, start + match[0].length])
    special.push(match[0])
  }
  const words = []
  for (const match of normalized.matchAll(WORD_RE)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    if (spans.some(([from, to]) => start < to && end > from)) continue
    const word = match[0]
    if (word.length < 2 || STOP_WORDS.has(word)) continue
    words.push(stemWord(word))
  }
  return [...new Set([...special, ...words])].slice(0, 14)
}

/** @param {string} haystack @param {string} needle @returns {number} non-overlapping occurrences. */
function countOccurrences(haystack, needle) {
  if (needle === '') return 0
  let count = 0
  let at = 0
  while ((at = haystack.indexOf(needle, at)) !== -1) {
    count += 1
    at += needle.length
  }
  return count
}

/**
 * Parse the small YAML front-matter block Obsidian notes carry here.
 * Only simple `key: value` scalars are needed for display and ranking.
 * @param {string} source - whole note text.
 * @returns {{ data: Record<string, string>, body: string }} front matter and Markdown body.
 */
export function parseFrontmatter(source) {
  const text = String(source).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!text.startsWith('---\n')) return { data: {}, body: text }
  const lines = text.split('\n')
  let end = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') { end = index; break }
  }
  if (end === -1) return { data: {}, body: text }
  const data = {}
  for (const line of lines.slice(1, end)) {
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    let value = line.slice(colon + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    data[key] = value
  }
  return { data, body: lines.slice(end + 1).join('\n').replace(/^\n+/, '') }
}

/** @param {string} path @returns {boolean} whether the file name is a Markdown note. */
function isMarkdown(path) {
  return extname(path).toLowerCase() === '.md'
}

/**
 * Collect Markdown files below one directory, skipping hidden metadata dirs.
 * @param {string} directory - absolute directory.
 * @param {string[]} out - accumulator of absolute file paths.
 */
function walkMarkdown(directory, out) {
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    return
  }
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
      walkMarkdown(full, out)
    } else if (entry.isFile() && isMarkdown(entry.name)) {
      out.push(full)
    }
  }
}

/**
 * Discover sources and build the in-memory search index.
 *
 * Each top-level folder directly below the vault root that contains Markdown
 * notes becomes a selectable source. A vault root without such folders is
 * treated as one source named after the folder.
 *
 * @param {string} vaultRoot - directory holding the Obsidian vaults.
 * @returns {object} index with sources, documents, and a lookup map.
 */
export function buildIndex(vaultRoot) {
  const root = resolve(vaultRoot)
  const builtAt = Date.now()
  if (!existsSync(root)) {
    return { ok: false, root, builtAt, error: `Папка базы знаний не найдена: ${root}`, sources: [], docs: [], byKey: new Map() }
  }
  let rootStat
  try {
    rootStat = statSync(root)
  } catch {
    rootStat = null
  }
  if (rootStat === null || !rootStat.isDirectory()) {
    return { ok: false, root, builtAt, error: `${root} не является папкой.`, sources: [], docs: [], byKey: new Map() }
  }

  const candidates = []
  let entries = []
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch (error) {
    return { ok: false, root, builtAt, error: `Не удалось прочитать папку базы знаний: ${error.message}`, sources: [], docs: [], byKey: new Map() }
  }
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const files = []
    walkMarkdown(join(root, entry.name), files)
    if (files.length > 0) candidates.push({ id: `vault:${entry.name}`, label: entry.name, files })
  }
  if (candidates.length === 0) {
    const files = []
    walkMarkdown(root, files)
    if (files.length > 0) candidates.push({ id: 'vault:root', label: basename(root), files })
  }

  const sources = []
  const docs = []
  const byKey = new Map()
  for (const candidate of candidates) {
    let count = 0
    for (const file of candidate.files) {
      let raw
      try {
        raw = readFileSync(file, 'utf8')
      } catch {
        continue
      }
      const { data, body } = parseFrontmatter(raw)
      const firstHeading = /^#{1,6}\s+(.+)$/m.exec(body)
      let title = (data.title ?? '').trim()
      if (title === '' && firstHeading !== null) title = firstHeading[1].trim()
      if (title === '') title = basename(file, extname(file))
      const headings = (body.match(/^#{1,6}\s+.*$/gm) ?? []).join('\n')
      const relPath = relative(root, file).split(sep).join('/')
      const doc = {
        sourceId: candidate.id,
        source: candidate.label,
        relPath,
        absPath: file,
        title,
        body,
        length: body.length,
        normBody: normalizeText(body),
        normTitle: normalizeText(title),
        normPath: normalizeText(relPath),
        normHead: normalizeText(headings),
      }
      docs.push(doc)
      byKey.set(relPath.toLowerCase(), doc)
      count += 1
    }
    if (count > 0) sources.push({ id: candidate.id, label: candidate.label, count })
  }
  return { ok: true, root, builtAt, error: '', sources, docs, byKey }
}

/**
 * Build a compact excerpt around the first meaningful match.
 * @param {object} doc - indexed document.
 * @param {string[]} terms - normalized query terms.
 * @param {string} phrase - normalized full query.
 * @returns {{ snippet: string, line: number }} excerpt and 1-based source line.
 */
function makeSnippet(doc, terms, phrase) {
  let at = -1
  if (phrase.length >= 4) at = doc.normBody.indexOf(phrase)
  if (at < 0) {
    for (const term of terms) {
      const found = doc.normBody.indexOf(term)
      if (found >= 0 && (at < 0 || found < at)) at = found
    }
  }
  if (at < 0) at = 0
  const line = doc.body.slice(0, Math.max(0, at)).split('\n').length
  const before = 150
  const after = 230
  let start = Math.max(0, at - before)
  let end = Math.min(doc.body.length, at + after)
  if (start > 0) {
    const space = doc.body.indexOf(' ', start)
    if (space !== -1 && space < at) start = space + 1
  }
  if (end < doc.body.length) {
    const space = doc.body.lastIndexOf(' ', end)
    if (space > at) end = space
  }
  const snippet = doc.body.slice(start, end).replace(/\s+/g, ' ').trim()
  return { snippet: `${start > 0 ? '… ' : ''}${snippet}${end < doc.body.length ? ' …' : ''}`, line }
}

/**
 * Rank documents by term coverage, title and heading weight, and phrase hits.
 * @param {object} index - result of buildIndex.
 * @param {string} query - free-form query.
 * @param {number} limit - maximum number of hits.
 * @param {Set<string> | null} allowedIds - source ids the user allows, or null for all.
 * @returns {object[]} ordered hits with a snippet and line number.
 */
export function searchIndex(index, query, limit, allowedIds = null) {
  if (!index.ok) return []
  const normalized = normalizeText(query).replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY_LENGTH)
  const terms = queryTerms(normalized)
  if (terms.length === 0) return []
  const phrase = normalized.length >= 4 ? normalized : ''
  // Collect raw counts first so each term can be weighted by how rare it is
  // among the notes this user allows. Without that weighting a frequent term
  // such as "C#" would drown out a specific word such as "полиморфизм".
  const rows = []
  for (const doc of index.docs) {
    if (allowedIds !== null && !allowedIds.has(doc.sourceId)) continue
    const counts = terms.map((term) => {
      const inTitle = countOccurrences(doc.normTitle, term)
      const inHeadings = countOccurrences(doc.normHead, term)
      const inPath = countOccurrences(doc.normPath, term)
      const inBody = countOccurrences(doc.normBody, term)
      return { term, inTitle, inHeadings, inPath, inBody, present: inTitle + inHeadings + inPath + inBody > 0 }
    })
    const matched = counts.filter(count => count.present).length
    if (matched > 0) rows.push({ doc, counts, matched })
  }
  if (rows.length === 0) return []
  const weights = terms.map((_, termIndex) => {
    const df = rows.filter(row => row.counts[termIndex].present).length
    return Math.log(1 + rows.length / (df + 0.5))
  })
  const hits = []
  for (const { doc, counts, matched } of rows) {
    let score = 0
    counts.forEach((count, termIndex) => {
      if (!count.present) return
      score += weights[termIndex] * (
        Math.min(count.inTitle, 4) * 14 + Math.min(count.inHeadings, 6) * 4
        + Math.min(count.inPath, 3) * 2 + Math.min(count.inBody, 20) * 1.2
      )
    })
    score *= 1 + (matched / terms.length) * 1.15
    if (phrase !== '') {
      if (doc.normTitle.includes(phrase)) score += 16
      if (doc.normBody.includes(phrase)) score += 5
    }
    score /= Math.sqrt(1 + Math.min(doc.length, 90000) / 12000)
    const { snippet, line } = makeSnippet(doc, terms, phrase)
    hits.push({
      path: doc.relPath,
      title: doc.title,
      source: doc.source,
      sourceId: doc.sourceId,
      snippet,
      score: Math.round(score * 100) / 100,
      line,
    })
  }
  hits.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
  return hits.slice(0, limit)
}

/**
 * Read a numbered line window from one indexed note.
 * @param {object} index - result of buildIndex.
 * @param {string} relPath - path exactly as returned by search (Windows separators accepted).
 * @param {number} offset - 1-based first line.
 * @param {number} limit - maximum number of lines.
 * @param {number} maxChars - maximum characters in the returned text.
 * @returns {object | null} the window, or null when the note is not indexed.
 */
export function readIndexedNote(index, relPath, offset, limit, maxChars = MAX_READ_CHARS) {
  if (!index.ok || typeof relPath !== 'string' || relPath.length === 0 || relPath.length > 4096) return null
  const key = relPath.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()
  const doc = index.byKey.get(key)
  if (doc === undefined) return null
  const lines = doc.body.split(/\r?\n/)
  const totalLines = Math.max(1, lines.length)
  let from = Number.isFinite(offset) ? Math.trunc(offset) : 1
  from = Math.max(1, Math.min(from, totalLines))
  let count = Number.isFinite(limit) ? Math.trunc(limit) : 160
  count = Math.max(1, Math.min(count, MAX_READ_LINES_LIMIT))
  let to = Math.min(totalLines, from + count - 1)
  const out = []
  let chars = 0
  for (let index = from - 1; index < to; index += 1) {
    const textLine = `${index + 1}: ${lines[index]}`
    if (out.length > 0 && chars + textLine.length + 1 > maxChars) {
      to = index
      break
    }
    out.push(textLine)
    chars += textLine.length + 1
  }
  return {
    path: doc.relPath,
    title: doc.title,
    source: doc.source,
    sourceId: doc.sourceId,
    text: out.join('\n'),
    from,
    to,
    totalLines,
    nextOffset: to < totalLines ? to + 1 : 0,
  }
}

/* -------------------------------------------------------------------------- */
/* Model-facing values and their renderings                                    */
/* -------------------------------------------------------------------------- */

const HIT_SCHEMA = {
  type: 'object',
  properties: {
    path: { type: 'string' }, title: { type: 'string' }, source: { type: 'string' },
    sourceId: { type: 'string' }, snippet: { type: 'string' }, score: { type: 'number' }, line: { type: 'integer' },
  },
  required: ['path', 'title', 'source', 'sourceId', 'snippet', 'score', 'line'],
  additionalProperties: false,
}

const SEARCH_OUTPUT = {
  type: 'object',
  properties: {
    kind: { type: 'string' }, status: { type: 'string' }, query: { type: 'string' },
    sources: { type: 'array', items: { type: 'string' } },
    hits: { type: 'array', items: HIT_SCHEMA },
    total: { type: 'integer' }, message: { type: 'string' },
  },
  required: ['kind', 'status', 'query', 'sources', 'hits', 'total', 'message'],
  additionalProperties: false,
}

const READ_OUTPUT = {
  type: 'object',
  properties: {
    kind: { type: 'string' }, status: { type: 'string' }, path: { type: 'string' }, title: { type: 'string' },
    source: { type: 'string' }, text: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' },
    totalLines: { type: 'integer' }, nextOffset: { type: 'integer' }, message: { type: 'string' },
  },
  required: ['kind', 'status', 'path', 'title', 'source', 'text', 'from', 'to', 'totalLines', 'nextOffset', 'message'],
  additionalProperties: false,
}

/** @returns {object} a search value with every declared field present. */
function searchValue(status, query, extra = {}) {
  return {
    kind: 'search', status, query: query ?? '', sources: extra.sources ?? [], hits: extra.hits ?? [],
    total: extra.total ?? 0, message: extra.message ?? '',
  }
}

/** @returns {object} a read value with every declared field present. */
function readValue(status, relPath, extra = {}) {
  return {
    kind: 'read', status, path: extra.path ?? String(relPath ?? ''), title: extra.title ?? '', source: extra.source ?? '',
    text: extra.text ?? '', from: extra.from ?? 0, to: extra.to ?? 0, totalLines: extra.totalLines ?? 0,
    nextOffset: extra.nextOffset ?? 0, message: extra.message ?? '',
  }
}

/** @param {object} value - validated search value @returns {string} model-facing text. */
function renderSearch(value) {
  if (value.status === 'ok') {
    const lines = [
      `База знаний: найдено ${value.hits.length} заметок (источники: ${value.sources.join(', ')}).`,
      '',
    ]
    value.hits.forEach((hit, index) => {
      lines.push(`[${index + 1}] «${hit.title}» — ${hit.source} (строка ${hit.line})`)
      lines.push(`Путь: ${hit.path}`)
      lines.push(`Фрагмент: ${hit.snippet}`)
      lines.push('')
    })
    lines.push('Чтобы прочитать заметку или проверить детали, вызови kb_read с её путём.')
    return lines.join('\n')
  }
  if (value.status === 'empty') {
    return `В выбранных источниках базы знаний нет совпадений по запросу «${value.query}». `
      + 'Поиск лексический (по словам, а не по смыслу): попробуй синонимы или более короткий запрос, прежде чем утверждать, что темы в базе нет. '
      + 'Если совпадений так и нет — не выдавай общие знания за содержимое базы.'
  }
  if (value.status === 'disabled') {
    return 'База знаний отключена для этой сессии: она выключена в выборе источника или источник ещё не выбран. '
      + 'Не используй содержимое базы знаний в этом ответе и не утверждай, что ответ из неё.'
  }
  if (value.status === 'invalid-query') {
    return 'Запрос к базе знаний пуст или состоит только из служебных слов. Укажи в query содержательные ключевые слова.'
  }
  return `База знаний недоступна: ${value.message || 'неизвестная ошибка'}`
}

/** @param {object} value - validated read value @returns {string} model-facing text. */
function renderRead(value) {
  if (value.status === 'ok') {
    const lines = [
      `Документ из базы знаний: «${value.title}»`,
      `Источник: ${value.source}`,
      `Путь: ${value.path}`,
      `Строки ${value.from}–${value.to} из ${value.totalLines}`,
      '',
      value.text,
    ]
    if (value.nextOffset > 0) {
      lines.push('', `Продолжение: kb_read с path="${value.path}" и offset=${value.nextOffset}.`)
    }
    return lines.join('\n')
  }
  if (value.status === 'disabled') {
    return 'База знаний отключена для этой сессии: она выключена в выборе источника или источник ещё не выбран. '
      + 'Не используй содержимое базы знаний в этом ответе и не утверждай, что ответ из неё.'
  }
  if (value.status === 'not-selected') {
    return `Документ вне выбранного источника (${value.source || 'выбран другой источник'}). `
      + 'Ищи материал через kb_search среди доступных источников, выбранных пользователем.'
  }
  if (value.status === 'not-found') {
    return 'Заметка не найдена в базе знаний. Используй путь из результата kb_search без изменений.'
  }
  return `База знаний недоступна: ${value.message || 'неизвестная ошибка'}`
}

/** @param {object} value - validated search or read value @returns {object} compact presentation metadata. */
function presentationMeta(value) {
  if (value.kind === 'search') {
    if (value.status === 'ok') {
      return {
        kb: {
          kind: 'search', status: 'ok', query: value.query, sources: value.sources,
          hits: value.hits.map(hit => ({ title: hit.title, source: hit.source, path: hit.path, snippet: hit.snippet })),
        },
      }
    }
    return { kb: { kind: 'search', status: value.status, query: value.query, sources: value.sources, message: value.message } }
  }
  if (value.status === 'ok') {
    return {
      kb: {
        kind: 'read', status: 'ok', path: value.path, title: value.title, source: value.source,
        from: value.from, to: value.to, totalLines: value.totalLines,
      },
    }
  }
  return { kb: { kind: 'read', status: value.status, path: value.path, title: value.title, source: value.source, message: value.message } }
}

/* -------------------------------------------------------------------------- */
/* Local endpoint plumbing                                                     */
/* -------------------------------------------------------------------------- */

/** @param {unknown} value @returns {boolean} whether the value is a plausible Session id. */
function isSessionId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_SESSION_ID_LENGTH
    && /^[A-Za-z0-9._:-]+$/.test(value)
}

/** @param {any} request @returns {boolean} whether it originates on this machine. */
function isLoopbackRequest(request) {
  const address = request?.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** @param {any} request @returns {boolean} whether the browser request is same-origin. */
function isSameOriginRequest(request) {
  try {
    const site = String(request?.headers?.['sec-fetch-site'] ?? '').toLowerCase()
    if (site !== '' && site !== 'same-origin' && site !== 'none') return false
    const origin = request?.headers?.origin
    if (typeof origin === 'string' && origin !== '' && origin !== 'null') {
      const host = String(request?.headers?.host ?? '').toLowerCase()
      if (new URL(origin).host.toLowerCase() !== host) return false
    }
    return true
  } catch {
    return false
  }
}

/** @param {any} response @param {number} status @param {unknown} value */
function writeJson(response, status, value) {
  if (!response || response.destroyed || response.writableEnded) return
  try {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    response.end(JSON.stringify(value))
  } catch {
    // The socket went away before the response could be written.
  }
}

/** @param {any} request @param {number} limit @returns {Promise<any | undefined>} */
function readJsonBody(request, limit = 65536) {
  return new Promise((resolveBody) => {
    const chunks = []
    let size = 0
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      resolveBody(value)
    }
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        finish(undefined)
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        finish(undefined)
      }
    })
    request.on('error', () => finish(undefined))
    request.on('close', () => finish(undefined))
  })
}

/**
 * Build a loopback, same-origin, POST-only JSON route.
 * @param {(body: any) => any} operation - business operation.
 * @returns {(request: any, response: any) => Promise<void>} HTTP route handler.
 */
function route(operation) {
  return async (request, response) => {
    try {
      if (!isLoopbackRequest(request) || !isSameOriginRequest(request)) {
        writeJson(response, 403, { ok: false, code: 'FORBIDDEN', message: 'Только локальный запрос с того же источника.' })
        return
      }
      if ((request.method ?? 'GET') !== 'POST') {
        writeJson(response, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Используйте POST.' })
        return
      }
      const body = await readJsonBody(request)
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        writeJson(response, 400, { ok: false, code: 'BAD_BODY', message: 'Ожидалось JSON-тело запроса.' })
        return
      }
      try {
        writeJson(response, 200, await operation(body))
      } catch (error) {
        if (error instanceof KbError) {
          writeJson(response, error.httpStatus, { ok: false, code: error.code, message: error.message })
        } else {
          writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Внутренняя ошибка базы знаний.' })
        }
      }
    } catch {
      if (!response.headersSent) {
        writeJson(response, 500, { ok: false, code: 'INTERNAL', message: 'Внутренняя ошибка базы знаний.' })
      } else if (!response.writableEnded) {
        try { response.end() } catch { /* socket gone */ }
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Configuration, persistence and plugin entry                                 */
/* -------------------------------------------------------------------------- */

/**
 * Normalize the row's config and environment overrides.
 * @param {any} raw - config passed to apply (may be undefined).
 * @returns {{vaultRoot:string, refreshMs:number, maxResults:number, maxReadLines:number, stateFile:string}}
 */
export function resolveConfig(raw) {
  const input = raw !== null && typeof raw === 'object' ? raw : {}
  const pickString = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : '')
  const root = pickString(input.vaultRoot) || pickString(process.env.OBSIDIAN_KB_ROOT) || DEFAULT_VAULT_ROOT
  const refresh = Number(input.refreshMs)
  const maxResults = Number(input.maxResults)
  const maxLines = Number(input.maxReadLines)
  const stateFile = pickString(input.stateFile) || pickString(process.env.OBSIDIAN_KB_STATE)
    || join(homedir(), '.dsh', 'obsidian-kb-state.json')
  return {
    vaultRoot: root,
    refreshMs: Number.isFinite(refresh) && refresh >= 1000 ? Math.min(refresh, 3600000) : 30000,
    maxResults: Number.isFinite(maxResults) && maxResults >= 1 ? Math.min(Math.trunc(maxResults), MAX_RESULTS_LIMIT) : 5,
    maxReadLines: Number.isFinite(maxLines) && maxLines >= 1 ? Math.min(Math.trunc(maxLines), MAX_READ_LINES_LIMIT) : 160,
    stateFile,
  }
}

/** @param {string} stateFile @returns {Map<string,string>} previously saved Session selections. */
function loadSelections(stateFile) {
  try {
    const parsed = JSON.parse(readFileSync(stateFile, 'utf8'))
    if (parsed !== null && typeof parsed === 'object' && parsed.selections !== null && typeof parsed.selections === 'object') {
      return new Map(Object.entries(parsed.selections).filter(([key, value]) => isSessionId(key) && typeof value === 'string'))
    }
  } catch {
    // Missing or malformed state is not an error: every Session then starts with "off".
  }
  return new Map()
}

/** @param {string} stateFile @param {Map<string,string>} selections */
function saveSelections(stateFile, selections) {
  try {
    mkdirSync(dirname(stateFile), { recursive: true })
    const temp = `${stateFile}.${process.pid}.tmp`
    writeFileSync(temp, JSON.stringify({ version: 1, selections: Object.fromEntries(selections) }, null, 2), 'utf8')
    renameSync(temp, stateFile)
  } catch {
    // Persistence is best-effort; the in-memory selection still applies.
  }
}

/**
 * Host entry point.
 * @param {any} ctx - Cordis Host context.
 * @param {any} rawConfig - the row's config.
 */
export function apply(ctx, rawConfig) {
  const config = resolveConfig(rawConfig)
  let index = null
  const selections = loadSelections(config.stateFile)

  const ensureIndex = (force = false) => {
    if (index !== null && index.ok && !force && Date.now() - index.builtAt < config.refreshMs) return index
    index = buildIndex(config.vaultRoot)
    return index
  }

  const effectiveSelection = (currentIndex, raw) => {
    if (raw === 'all' || raw === 'off') return raw
    // A stored source id is kept even when its folder disappeared. Mapping it
    // to "all" would silently widen the user's chosen scope.
    if (typeof raw === 'string' && raw !== '') return raw
    return 'off'
  }

  const describeState = (sessionId) => {
    const currentIndex = ensureIndex()
    const explicit = selections.has(sessionId)
    // Sessions without an explicit choice start disabled on the Host. The
    // interactive picker makes its own visible default (off for a new session)
    // explicit on mount; a delegated session that never showed the picker
    // stays safely off.
    const selection = effectiveSelection(currentIndex, selections.get(sessionId) ?? 'off')
    return {
      ok: true,
      available: currentIndex.ok,
      error: currentIndex.ok ? '' : currentIndex.error,
      root: currentIndex.root,
      sources: currentIndex.sources,
      total: currentIndex.sources.reduce((sum, source) => sum + source.count, 0),
      selection,
      explicit,
    }
  }

  /** @param {string} sessionId @returns {Set<string> | null} allowed source ids, or null when disabled. */
  const allowedSources = (sessionId) => {
    const currentIndex = ensureIndex()
    const selection = effectiveSelection(currentIndex, selections.get(sessionId) ?? 'off')
    if (selection === 'off') return { disabled: true, ids: null, labels: [], missing: false, missingId: '' }
    if (selection === 'all') {
      return {
        disabled: false, ids: new Set(currentIndex.sources.map(source => source.id)),
        labels: currentIndex.sources.map(source => source.label), missing: false, missingId: '',
      }
    }
    const source = currentIndex.sources.find(candidate => candidate.id === selection)
    if (source === undefined) {
      return { disabled: false, ids: new Set(), labels: [], missing: true, missingId: selection }
    }
    return { disabled: false, ids: new Set([source.id]), labels: [source.label], missing: false, missingId: '' }
  }

  const missingScopeMessage = scope => `Выбранный источник «${scope.missingId}» больше не найден в папке базы знаний. Выберите другой источник в выборе источника в нижней строке композера.`

  const runSearch = (rawArgs, sessionId) => {
    const args = rawArgs !== null && typeof rawArgs === 'object' ? rawArgs : {}
    const query = typeof args.query === 'string' ? args.query.trim() : ''
    if (query === '') return searchValue('invalid-query', '')
    if (queryTerms(query).length === 0) return searchValue('invalid-query', query)
    const currentIndex = ensureIndex()
    if (!currentIndex.ok) return searchValue('unavailable', query, { message: currentIndex.error })
    const scope = allowedSources(sessionId)
    if (scope.disabled) return searchValue('disabled', query)
    if (scope.missing) return searchValue('unavailable', query, { message: missingScopeMessage(scope) })
    if (currentIndex.sources.length === 0) return searchValue('unavailable', query, { message: 'Не найдено ни одной заметки Markdown.' })
    let limit = Number(args.limit)
    if (!Number.isFinite(limit)) limit = config.maxResults
    limit = Math.max(1, Math.min(Math.trunc(limit), MAX_RESULTS_LIMIT))
    const hits = searchIndex(currentIndex, query, limit, scope.ids)
    if (hits.length === 0) return searchValue('empty', query, { sources: scope.labels })
    return searchValue('ok', query, { sources: [...new Set(hits.map(hit => hit.source))], hits, total: hits.length })
  }

  const runRead = (rawArgs, sessionId) => {
    const args = rawArgs !== null && typeof rawArgs === 'object' ? rawArgs : {}
    const requested = typeof args.path === 'string' ? args.path.trim() : ''
    if (requested === '') return readValue('not-found', '')
    const currentIndex = ensureIndex()
    if (!currentIndex.ok) return readValue('unavailable', requested, { message: currentIndex.error })
    const scope = allowedSources(sessionId)
    if (scope.disabled) return readValue('disabled', requested)
    if (scope.missing) return readValue('unavailable', requested, { message: missingScopeMessage(scope) })
    const note = readIndexedNote(currentIndex, requested, Number(args.offset), Number(args.limit) || config.maxReadLines)
    if (note === null) return readValue('not-found', requested)
    if (scope.ids !== null && !scope.ids.has(note.sourceId)) {
      return readValue('not-selected', requested, { path: note.path, title: note.title, source: note.source })
    }
    return readValue('ok', requested, note)
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATE_PATH,
    auth: 'anonymous',
    handler: route((body) => {
      if (!isSessionId(body.sessionId)) throw new KbError('BAD_SESSION', 'Некорректный идентификатор сессии.', 400)
      return describeState(body.sessionId)
    }),
  }), 'obsidian-kb: state route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SELECT_PATH,
    auth: 'anonymous',
    handler: route((body) => {
      if (!isSessionId(body.sessionId)) throw new KbError('BAD_SESSION', 'Некорректный идентификатор сессии.', 400)
      const currentIndex = ensureIndex()
      const requested = typeof body.selection === 'string' ? body.selection : ''
      if (requested !== 'all' && requested !== 'off' && !currentIndex.sources.some(source => source.id === requested)) {
        throw new KbError('BAD_SOURCE', 'Такой источник не найден.', 400)
      }
      selections.set(body.sessionId, requested)
      saveSelections(config.stateFile, selections)
      return describeState(body.sessionId)
    }),
  }), 'obsidian-kb: select route')

  const guidance = [
    'У тебя есть доступ к личной базе знаний Obsidian через инструменты kb_search и kb_read.',
    'Перед ответом на вопрос, который может быть освещён в базе, вызови kb_search. Поиск всегда идёт только по источнику, выбранному пользователем в выборе источника в нижней строке композера; не обходи и не меняй этот выбор.',
    'Если kb_search вернул status "ok" с найденными заметками, открой нужную заметку через kb_read, прежде чем опираться на детали. В итоговом ответе для каждого факта из базы назови источник и заметку, например: «Из базы знаний (CSharp and .NET — «Массивы»): …».',
    'Никогда не выдавай догадку за информацию из базы знаний.',
    'Поиск лексический (по словам, а не по смыслу). Если kb_search вернул status "empty", сначала попробуй синонимы или более короткий запрос. Если совпадений так и нет, скажи, что по этому запросу в базе знаний ничего не нашлось, и только затем можешь ответить из общих знаний, явно пометив это как ответ не из базы.',
    'Если status "disabled", база знаний отключена для этой сессии (выключена в выборе источника или источник не выбран): не используй эти инструменты и не утверждай, что ответ опирается на базу.',
    'Карточки и бейдж в интерфейсе показывают только факт поиска или чтения заметки. Ссылайся в тексте ответа лишь на те заметки, которые действительно использовал.',
  ].join('\n')

  const searchTool = {
    name: 'kb_search',
    description: 'Search the notes of the user\'s Obsidian knowledge base. The active source (all sources, one source chosen by the user, or disabled) is set in the knowledge-base source picker in the composer tool row; the tool always honours that choice. Returns the best matching notes with source, title, path, a short snippet and its line number. Use kb_read to read a note that looks relevant.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query in Russian or English; keywords and identifiers work best.' },
        limit: { type: 'integer', description: 'Maximum number of notes to return, 1–10. Defaults to the plugin setting (5).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: {
      schema: SEARCH_OUTPUT,
      render: (_args, value) => [{ type: 'text', text: renderSearch(value) }],
      presentationMeta: (_args, value) => presentationMeta(value),
    },
    guidance: { section: 'obsidian-knowledge-base', order: 'TOOL_WEB_SEARCH', text: guidance },
    execute: async (args, exec) => runSearch(args, String(exec?.agent?.id ?? '')),
  }

  const readTool = {
    name: 'kb_read',
    description: 'Read one note from the user\'s Obsidian knowledge base by the path returned from kb_search. Returns numbered lines and honours the source chosen by the user in the knowledge-base picker; a note from a different source is refused.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of a note exactly as returned by kb_search.' },
        offset: { type: 'integer', description: '1-based first line to return. Defaults to 1.' },
        limit: { type: 'integer', description: 'Maximum number of lines to return (at most 400). Defaults to the plugin setting (160).' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    output: {
      schema: READ_OUTPUT,
      render: (_args, value) => [{ type: 'text', text: renderRead(value) }],
      presentationMeta: (_args, value) => presentationMeta(value),
    },
    execute: async (args, exec) => runRead(args, String(exec?.agent?.id ?? '')),
  }

  ctx.effect(() => ctx.tools.register(searchTool), 'obsidian-kb: kb_search')
  ctx.effect(() => ctx.tools.register(readTool), 'obsidian-kb: kb_read')
}
