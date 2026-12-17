// "Ask away" — public questions and answers (Reddit-style), no private messages.
// Backend endpoints (docs/API_CONTRACT.md → "Ask away"); until they exist the board
// runs on this device only (posts are saved in this browser).
import { http, withFallback } from './http.js'
import { getSession } from './auth.js'

export const TOPICS = [
  { id: 'transport', label: 'Getting around' },
  { id: 'food', label: 'Food' },
  { id: 'access', label: 'Accessibility' },
  { id: 'sights', label: 'Places to see' },
  { id: 'stay', label: 'Stay' },
  { id: 'safety', label: 'Safety' },
  { id: 'other', label: 'Other' },
]

/* ------------------------------ public-only rule ------------------------------ */

const PHONE = /(?:\+?\d[\s-]?){10,}/
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
const DM = /\b(dm|inbox|whats\s?app|telegram|message me|text me|call me|pm me)\b/i
/** Ask away is public: no phone numbers, emails or "DM me". → '' or a message */
export function contactProblem(text) {
  if (PHONE.test(text)) return 'Please remove the phone number. Ask away is for public answers only.'
  if (EMAIL.test(text)) return 'Please remove the email address. Ask away is for public answers only.'
  if (DM.test(text)) return 'Ask away has no private messages. Please keep the conversation here, in public.'
  return ''
}

/* ------------------------------ local (sample) store ------------------------------ */

const KEY = 'yp:ask'
const H = 3600 * 1000

// Starts empty: every post shows the real name of the person who wrote it.
// (Older versions shipped labelled example posts — they are removed on load.)
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (v?.questions) {
      const clean = {
        votes: v.votes || {},
        questions: v.questions.filter((q) => !q.example).map((q) => ({
          ...q, answers: (q.answers || []).filter((x) => !x.example).map((x) => ({ ...x, replies: (x.replies || []).filter((r) => !r.example) })),
        })),
      }
      if (JSON.stringify(clean) !== JSON.stringify(v)) save(clean)
      return clean
    }
  } catch { /* ignore */ }
  return { votes: {}, questions: [] }
}
function save(store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* full or private */ }
}
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

function me() {
  const s = getSession()
  if (s?.kind !== 'user') return null
  return { id: s.user.id, name: s.user.name, avatar: s.user.avatar || '' }
}
const countAnswers = (q) => (q.answers || []).reduce((n, a) => n + 1 + (a.replies?.length || 0), 0)

/* ---------------------------------- ranking ---------------------------------- */

export function hotScore(q, now = Date.now()) {
  const hours = (now - Date.parse(q.created_at)) / H
  return (q.score + countAnswers(q) * 0.5 + 1) / (hours + 2) ** 1.5
}
export function sortQuestions(list, sort) {
  const l = [...list]
  if (sort === 'new') return l.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  if (sort === 'top') return l.sort((a, b) => b.score - a.score)
  return l.sort((a, b) => hotScore(b) - hotScore(a))
}

const summary = (q, votes = {}) => ({
  id: q.id, title: q.title, body: q.body, topic: q.topic, place_id: q.place_id, place_name: q.place_name,
  author: q.author, example: Boolean(q.example), created_at: q.created_at, score: q.score,
  my_vote: votes[q.id] || 0, answers_count: countAnswers(q),
})

/* ------------------------------------ API ------------------------------------ */

const needUser = () => {
  const u = me()
  if (!u) { const e = new Error('Please sign in to post on Ask away.'); e.code = 'signin'; throw e }
  return u
}

/** → [{ id, title, body, topic, place_id, place_name, author, created_at, score, my_vote, answers_count, example }] */
export async function listQuestions({ sort = 'hot', topic = '', q = '', place = '' } = {}) {
  return withFallback(
    'questions',
    async () => {
      const params = new URLSearchParams({ sort, ...(topic && { topic }), ...(q && { q }), ...(place && { place_id: place }) })
      const list = await http(`/questions?${params}`)
      return (Array.isArray(list) ? list : list.items || [])
    },
    async () => {
      const s = load()
      const term = q.trim().toLowerCase()
      const list = s.questions
        .filter((x) => !topic || x.topic === topic)
        .filter((x) => !place || x.place_id === place)
        .filter((x) => !term || `${x.title} ${x.body} ${x.place_name}`.toLowerCase().includes(term))
        .map((x) => summary(x, s.votes))
      return sortQuestions(list, sort)
    },
  )
}

/** → { question, answers: [{ id, body, author, created_at, score, my_vote, replies: [...] }] } */
export async function getQuestion(id) {
  return withFallback(
    'questions/detail',
    async () => http(`/questions/${encodeURIComponent(id)}`),
    async () => {
      const s = load()
      const q = s.questions.find((x) => x.id === id)
      if (!q) { const e = new Error('This question was removed.'); e.status = 404; throw e }
      const mark = (a) => ({ ...a, my_vote: s.votes[a.id] || 0, replies: (a.replies || []).map(mark).sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at)) })
      return { question: summary(q, s.votes), answers: (q.answers || []).map(mark).sort((x, y) => y.score - x.score) }
    },
  )
}

export async function askQuestion({ title, body, topic, place_id, place_name }) {
  const author = needUser()
  const problem = contactProblem(`${title} ${body}`)
  if (problem) throw new Error(problem)
  return withFallback(
    'questions/create',
    async () => http('/questions', { method: 'POST', body: { title, body, topic, place_id: place_id || null } }),
    async () => {
      const s = load()
      const q = { id: uid(), title, body, topic, place_id: place_id || null, place_name: place_name || '', author, created_at: new Date().toISOString(), score: 1, answers: [] }
      s.questions.unshift(q)
      s.votes[q.id] = 1
      save(s)
      return summary(q, s.votes)
    },
  )
}

export async function answer(questionId, body, parentId = null) {
  const author = needUser()
  const problem = contactProblem(body)
  if (problem) throw new Error(problem)
  return withFallback(
    'questions/answer',
    async () => http(`/questions/${encodeURIComponent(questionId)}/answers`, { method: 'POST', body: { body, parent_id: parentId } }),
    async () => {
      const s = load()
      const q = s.questions.find((x) => x.id === questionId)
      if (!q) throw new Error('This question was removed.')
      const a = { id: uid(), body, author, created_at: new Date().toISOString(), score: 1, replies: [] }
      if (parentId) {
        const parent = q.answers.find((x) => x.id === parentId)
        if (!parent) throw new Error('That answer was removed.')
        parent.replies = [...(parent.replies || []), a]
      } else q.answers.push(a)
      s.votes[a.id] = 1
      save(s)
      return a
    },
  )
}

/** value: 1 (up), -1 (down) or 0 (clear). kind: 'question' | 'answer' */
export async function vote(kind, id, value) {
  needUser()
  return withFallback(
    'votes',
    async () => http(`/${kind === 'question' ? 'questions' : 'answers'}/${encodeURIComponent(id)}/vote`, { method: 'POST', body: { value } }),
    async () => {
      const s = load()
      const prev = s.votes[id] || 0
      const find = () => {
        for (const q of s.questions) {
          if (q.id === id) return q
          for (const a of q.answers || []) {
            if (a.id === id) return a
            const r = (a.replies || []).find((x) => x.id === id)
            if (r) return r
          }
        }
        return null
      }
      const item = find()
      if (!item) throw new Error('That post was removed.')
      item.score += value - prev
      if (value) s.votes[id] = value
      else delete s.votes[id]
      save(s)
      return { score: item.score, my_vote: value }
    },
  )
}

export async function reportPost(kind, id, reason) {
  return withFallback(
    'reports/posts',
    async () => http(`/${kind === 'question' ? 'questions' : 'answers'}/${encodeURIComponent(id)}/report`, { method: 'POST', body: { reason } }),
    async () => ({ ok: true, sample: true }),
  )
}

/** Authors can delete their own question or answer. */
export async function deletePost(kind, id, questionId) {
  const u = needUser()
  return withFallback(
    'questions/delete',
    async () => http(`/${kind === 'question' ? 'questions' : 'answers'}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    async () => {
      const s = load()
      if (kind === 'question') {
        const q = s.questions.find((x) => x.id === id)
        if (q?.author?.id !== u.id) throw new Error('You can only delete your own posts.')
        s.questions = s.questions.filter((x) => x.id !== id)
      } else {
        const q = s.questions.find((x) => x.id === questionId)
        if (!q) return { ok: true }
        const own = (a) => a.author?.id === u.id
        const top = q.answers.find((a) => a.id === id)
        if (top) { if (!own(top)) throw new Error('You can only delete your own posts.'); q.answers = q.answers.filter((a) => a.id !== id) }
        else for (const a of q.answers) {
          const r = (a.replies || []).find((x) => x.id === id)
          if (r) { if (!own(r)) throw new Error('You can only delete your own posts.'); a.replies = a.replies.filter((x) => x.id !== id) }
        }
      }
      save(s)
      return { ok: true }
    },
  )
}

export const myId = () => me()?.id || null
