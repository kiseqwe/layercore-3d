import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface RagChunk {
  id: string
  docFile: string
  docTitle: string
  section: string
  content: string
  tags: string[]
  hasLevel2: boolean
}

export interface RetrievedChunk extends RagChunk {
  score: number
}

interface IndexedChunk {
  chunk: RagChunk
  wordFreq: Map<string, number>
  ngramFreq: Map<string, number>
  headingTerms: Set<string>
  tagTerms: Set<string>
  wordLen: number
  ngramLen: number
}

interface RagIndex {
  chunks: IndexedChunk[]
  wordDf: Map<string, number>
  ngramDf: Map<string, number>
  avgWordLen: number
  avgNgramLen: number
  docCount: number
}

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const DOCS_DIR = path.join(__dirname, 'docs')

const STOP_WORDS = new Set([
  'і', 'й', 'та', 'або', 'чи', 'але', 'що', 'як', 'для', 'при', 'від', 'до', 'на', 'у', 'в', 'з', 'із', 'зі',
  'по', 'за', 'про', 'під', 'над', 'не', 'ні', 'так', 'це', 'цей', 'ця', 'ці', 'той', 'такий', 'який', 'яка',
  'яке', 'які', 'є', 'буде', 'бути', 'можна', 'треба', 'потрібно', 'мені', 'мене', 'ви', 'ми', 'вони', 'його',
  'її', 'їх', 'тут', 'там', 'ще', 'вже', 'дуже', 'лише', 'тільки', 'якщо', 'коли', 'де', 'хто', 'скільки',
  'я', 'ти', 'він', 'вона', 'воно', 'нам', 'вам', 'свій', 'свою', 'свої', 'свого', 'усі', 'всі', 'все', 'весь',
  'також', 'через', 'після', 'перед', 'між', 'щоб', 'аби', 'бо', 'тому', 'проте', 'однак', 'навіть',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'can', 'how', 'what', 'why',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'about', 'into', 'when', 'where', 'which',
])

// Domain synonym groups (Ukrainian + English 3D printing terminology)
const SYNONYM_GROUPS: string[][] = [
  ['warping', 'варпінг', 'відклеювання', 'відклеюється', 'загинання', 'піднімаються', 'краї', 'адгезія'],
  ['stringing', 'oozing', 'павутиння', 'нитки', 'соплі', 'ретракт', 'retraction', 'відкат'],
  ['under-extrusion', 'underextrusion', 'недоекструзія', 'пропуски', 'пористі', 'клацає', 'екструдер', 'flow'],
  ['layer-shift', 'shift', 'зміщення', 'зсув', 'сходинка', 'ремені', 'шків'],
  ['delamination', 'деламінація', 'розшарування', 'тріщини', 'розшаровується'],
  ['elephant', 'слоняча', 'нога', 'z-offset', 'перший', 'шар', 'bed-mesh'],
  ['ghosting', 'ringing', 'ехо', 'відлуння', 'вібрації', 'резонанс', 'input-shaper'],
  ['z-banding', 'wobble', 'banding', 'смуги', 'хвилі', 'гвинти', 'pid'],
  ['overhang', 'overhangs', 'нависання', 'провисання', 'мости', 'bridging', 'підтримки', 'supports'],
  ['blobs', 'zits', 'seam', 'z-seam', 'шов', 'краплі', 'пухирці', 'scarf'],
  ['heat-creep', 'clog', 'засмічення', 'затор', 'пробка', 'пробій', 'радіатор'],
  ['infill', 'заповнення', 'gyroid', 'cubic', 'grid', 'периметри', 'стінки', 'walls'],
  ['clearance', 'зазор', 'допуск', 'допуски', 'посадка', 'гвинти', 'різьба', 'm3', 'm4', 'm5'],
  ['heat-set', 'inserts', 'втулка', 'втулки', 'латунні', 'вплавні'],
  ['non-manifold', 'manifold', 'сітка', 'mesh', 'дірки', 'ремонт', 'нормалі'],
  ['ацетон', 'баня', 'згладжування', 'шліфування', 'склеювання', 'клей', 'фарбування', 'постобробка'],
  ['сушка', 'сушити', 'вологий', 'волога', 'гігроскопічність', 'зберігання'],
  ['nylon', 'нейлон', 'pa', 'pa-cf', 'карбон', 'pc', 'полікарбонат', 'hips', 'спецпластик'],
  ['знижка', 'знижки', 'тираж', 'партія', 'ціна', 'вартість', 'тариф', 'формула'],
  ['авто', 'машина', 'салон', 'сонце', 'вулиця', 'uv', 'ультрафіолет', 'asa'],
  ['гнучкий', 'гума', 'чохол', 'прокладка', 'демпфер', 'ущільнювач', 'tpu'],
  ['шестерня', 'шестерні', 'зубці', 'дрібна', 'fine', '0.12'],
  ['великий', 'макет', 'розрізання', 'секції', '350', 'ластівчин', 'штифти'],
]

const SYNONYM_LOOKUP = new Map<string, string[]>()
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const existing = SYNONYM_LOOKUP.get(term) ?? []
    for (const peer of group) {
      if (peer !== term && !existing.includes(peer)) {
        existing.push(peer)
      }
    }
    SYNONYM_LOOKUP.set(term, existing)
  }
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/(?<=\D)\.|\.(?=\D)|^\.|\.$/g, ' ')
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/(?:^|\s)-+|-+(?:\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stemToken(token: string): string {
  // Light morphological normalization for Ukrainian & English inflections
  if (/^[а-яіїєґ]+$/u.test(token) && token.length >= 5) {
    return (
      token.replace(
        /(ами|ями|ові|еві|єві|ого|его|ому|ему|ими|іми|ння|ття|ість|ості|ати|яти|ити|іти|ють|ать|ять|ться|еться|иться|ою|ею|єю|ів|їв|ій|их|іх|им|ім|ам|ям|ах|ях|ом|ем|єм|а|я|у|ю|и|і|е|є|о)$/u,
        '',
      ) || token.slice(0, 4)
    )
  }
  if (/^[a-z]+$/.test(token) && token.length >= 5) {
    return token.replace(/(ing|ies|ied|ed|es|s)$/, '') || token
  }
  return token
}

function tokenizeWords(input: string, expandSynonyms = false): string[] {
  const normalized = normalizeText(input)
  if (!normalized) return []
  const rawTokens = normalized.split(' ').filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
  const result: string[] = []
  const seenExpanded = new Set<string>()

  for (const t of rawTokens) {
    result.push(t)
    const stemmed = stemToken(t)
    if (stemmed && stemmed.length >= 3 && stemmed !== t) {
      result.push(stemmed)
    }

    if (expandSynonyms) {
      const peers = SYNONYM_LOOKUP.get(t) ?? (stemmed ? SYNONYM_LOOKUP.get(stemmed) : undefined)
      if (peers) {
        for (const peer of peers) {
          if (!seenExpanded.has(peer)) {
            seenExpanded.add(peer)
            result.push(peer)
            const peerStem = stemToken(peer)
            if (peerStem && peerStem.length >= 3 && peerStem !== peer) {
              result.push(peerStem)
            }
          }
        }
      }
    }
  }
  return result
}

function extractNgrams(input: string): string[] {
  const normalized = normalizeText(input)
  if (!normalized) return []
  const words = normalized.split(' ').filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
  const ngrams: string[] = []
  for (const w of words) {
    for (let i = 0; i <= w.length - 4; i++) {
      ngrams.push(w.slice(i, i + 4))
    }
  }
  return ngrams
}

function countFreq(tokens: string[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const token of tokens) {
    map.set(token, (map.get(token) ?? 0) + 1)
  }
  return map
}

function extractTagsFromContent(text: string): string[] {
  const match = text.match(/^Теги:\s*(.+)$/im)
  if (!match) return []
  return match[1]
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

function chunkMarkdown(docFile: string, markdown: string): RagChunk[] {
  const lines = markdown.split(/\r?\n/)
  let docTitle = docFile.replace(/\.md$/i, '')
  let currentSection = 'Загальна інформація'
  let buffer: string[] = []
  const rawSections: { section: string; text: string }[] = []

  const flush = () => {
    const text = buffer.join('\n').trim()
    if (text) {
      rawSections.push({ section: currentSection, text })
    }
    buffer = []
  }

  for (const line of lines) {
    const h1 = line.match(/^#\s+(.+)$/)
    if (h1) {
      docTitle = h1[1].trim()
      continue
    }
    const h2 = line.match(/^##\s+(.+)$/)
    if (h2) {
      flush()
      currentSection = h2[1].trim()
      continue
    }
    buffer.push(line)
  }
  flush()

  const chunks: RagChunk[] = []
  let idx = 0

  for (const item of rawSections) {
    const tags = extractTagsFromContent(item.text)
    const hasLevel2 = /рівень\s*2|поглиблена діагностика/i.test(`${item.section}\n${item.text}`)

    if (item.text.length <= 1650) {
      chunks.push({
        id: `${docFile}#${++idx}`,
        docFile,
        docTitle,
        section: item.section,
        content: item.text,
        tags,
        hasLevel2,
      })
      continue
    }

    const paragraphs = item.text.split(/\n{2,}/)
    let acc = ''
    for (const p of paragraphs) {
      if (acc && acc.length + p.length + 2 > 1350) {
        chunks.push({
          id: `${docFile}#${++idx}`,
          docFile,
          docTitle,
          section: item.section,
          content: acc.trim(),
          tags,
          hasLevel2: /рівень\s*2|поглиблена діагностика/i.test(`${item.section}\n${acc}`),
        })
        acc = p
      } else {
        acc = acc ? `${acc}\n\n${p}` : p
      }
    }
    if (acc.trim()) {
      chunks.push({
        id: `${docFile}#${++idx}`,
        docFile,
        docTitle,
        section: item.section,
        content: acc.trim(),
        tags,
        hasLevel2: /рівень\s*2|поглиблена діагностика/i.test(`${item.section}\n${acc}`),
      })
    }
  }

  return chunks
}

function buildIndex(): RagIndex {
  const allChunks: RagChunk[] = []
  if (fs.existsSync(DOCS_DIR)) {
    const files = fs
      .readdirSync(DOCS_DIR)
      .filter((f) => f.endsWith('.md'))
      .sort()
    for (const file of files) {
      const content = fs.readFileSync(path.join(DOCS_DIR, file), 'utf-8')
      allChunks.push(...chunkMarkdown(file, content))
    }
  }

  const indexed: IndexedChunk[] = []
  const wordDf = new Map<string, number>()
  const ngramDf = new Map<string, number>()
  let totalWordLen = 0
  let totalNgramLen = 0

  for (const chunk of allChunks) {
    const fullText = `${chunk.docTitle} ${chunk.section} ${chunk.tags.join(' ')}\n${chunk.content}`
    const words = tokenizeWords(fullText, false)
    const ngrams = extractNgrams(fullText)
    const wordFreq = countFreq(words)
    const ngramFreq = countFreq(ngrams)
    const headingTerms = new Set(tokenizeWords(`${chunk.docTitle} ${chunk.section}`, false))
    const tagTerms = new Set(tokenizeWords(chunk.tags.join(' '), false))

    for (const term of wordFreq.keys()) {
      wordDf.set(term, (wordDf.get(term) ?? 0) + 1)
    }
    for (const ng of ngramFreq.keys()) {
      ngramDf.set(ng, (ngramDf.get(ng) ?? 0) + 1)
    }

    totalWordLen += words.length
    totalNgramLen += ngrams.length

    indexed.push({
      chunk,
      wordFreq,
      ngramFreq,
      headingTerms,
      tagTerms,
      wordLen: words.length || 1,
      ngramLen: ngrams.length || 1,
    })
  }

  const count = indexed.length || 1
  return {
    chunks: indexed,
    wordDf,
    ngramDf,
    avgWordLen: totalWordLen / count || 1,
    avgNgramLen: totalNgramLen / count || 1,
    docCount: new Set(allChunks.map((c) => c.docFile)).size,
  }
}

let cachedIndex: RagIndex | null = null

export function getRagIndex(): RagIndex {
  if (!cachedIndex) {
    cachedIndex = buildIndex()
  }
  return cachedIndex
}

export function resetRagIndex(): void {
  cachedIndex = null
}

export function getRagStats(): { documents: number; chunks: number } {
  const index = getRagIndex()
  return {
    documents: index.docCount,
    chunks: index.chunks.length,
  }
}

function bm25Score(
  queryTerms: string[],
  termFreq: Map<string, number>,
  dfMap: Map<string, number>,
  docLen: number,
  avgDocLen: number,
  totalDocs: number,
): number {
  const k1 = 1.5
  const b = 0.75
  let score = 0

  for (const term of new Set(queryTerms)) {
    const tf = termFreq.get(term) ?? 0
    if (tf === 0) continue
    const df = dfMap.get(term) ?? 0
    const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5))
    const denom = tf + k1 * (1 - b + b * (docLen / avgDocLen))
    score += idf * ((tf * (k1 + 1)) / denom)
  }

  return score
}

export function retrieveRagChunks(query: string, topK = 5): RetrievedChunk[] {
  const index = getRagIndex()
  if (index.chunks.length === 0) return []

  const directWords = tokenizeWords(query, false)
  const expandedWords = tokenizeWords(query, true)
  const queryNgrams = extractNgrams(query)
  if (expandedWords.length === 0 && queryNgrams.length === 0) return []

  const wantsDeepDiagnosis =
    /не допомогл|базові кроки|поглиблен|рівень\s*2|залишилась|усе зробив|все виконав/iu.test(query)

  const totalChunks = index.chunks.length
  const scored: RetrievedChunk[] = []

  for (const item of index.chunks) {
    const directWordScore = bm25Score(
      directWords,
      item.wordFreq,
      index.wordDf,
      item.wordLen,
      index.avgWordLen,
      totalChunks,
    )
    const expandedWordScore = bm25Score(
      expandedWords,
      item.wordFreq,
      index.wordDf,
      item.wordLen,
      index.avgWordLen,
      totalChunks,
    )
    const ngramScore = bm25Score(
      queryNgrams,
      item.ngramFreq,
      index.ngramDf,
      item.ngramLen,
      index.avgNgramLen,
      totalChunks,
    )

    let headingBonus = 0
    for (const term of new Set(directWords)) {
      if (item.headingTerms.has(term)) headingBonus += 9.0
      if (item.tagTerms.has(term)) headingBonus += 6.0
    }

    const level2Boost = wantsDeepDiagnosis && item.chunk.hasLevel2 ? 3.5 : 0

    const totalScore =
      directWordScore * 1.45 + expandedWordScore * 0.65 + ngramScore * 0.4 + headingBonus + level2Boost

    if (totalScore > 0.45) {
      scored.push({
        ...item.chunk,
        score: Number(totalScore.toFixed(3)),
      })
    }
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, topK)
}
