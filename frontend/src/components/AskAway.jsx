// Ask away (#ask) — public questions and answers about Puducherry, Reddit-style:
// ask, answer, reply, vote, sort (Hot / New / Top), filter by topic or place, report.
// There are deliberately NO private messages: everything stays public.
import { useEffect, useMemo, useState } from 'react'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import {
  MessagesSquare, ArrowBigUp, ArrowBigDown, MessageCircle, Search, Plus, ArrowLeft, Flag, Trash2, MapPin, Loader2, CornerDownRight, ShieldCheck, EyeOff,
} from 'lucide-react'
import { useBlocked, isBlocked, blockAuthor, unblockAuthor } from '../state/blockList.js'
import { listQuestions, getQuestion, askQuestion, answer, vote, reportPost, deletePost, TOPICS, contactProblem, myId } from '../api/ask.js'
import { getAllPlaces } from '../api/client.js'
import { useSession, signOut } from '../api/auth.js'
import { SectionTitle, ErrorState, LoadingState, errorText } from './ui.jsx'

const SORTS = [
  { id: 'hot', label: 'Hot' },
  { id: 'new', label: 'New' },
  { id: 'top', label: 'Top' },
]
const topicLabel = (id) => TOPICS.find((t) => t.id === id)?.label || 'Other'

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export default function AskAway() {
  const [openId, setOpenId] = useState(null)
  return openId
    ? <Thread id={openId} onBack={() => setOpenId(null)} />
    : <Board onOpen={setOpenId} />
}

function Title() {
  return <SectionTitle icon={MessagesSquare} title="Ask away" />
}

/* ---------------------------------- votes ---------------------------------- */

function Votes({ kind, item, onChange, vertical = true }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const cast = async (v) => {
    const next = item.my_vote === v ? 0 : v
    setBusy(true); setErr('')
    try { const r = await vote(kind, item.id, next); onChange({ ...item, ...r }) } catch (e) { setErr(e.code === 'signin' ? 'Sign in to vote' : errorText(e)) } finally { setBusy(false) }
  }
  const btn = (on) => `grid h-9 w-9 place-items-center rounded-lg transition ${on ? 'bg-gold-500 text-brand-900' : 'text-slate-500 hover:bg-gold-100 hover:text-brand-800'}`
  return (
    <div className={`flex ${vertical ? 'flex-col' : 'flex-row'} items-center gap-0.5`} onClick={(e) => e.stopPropagation()}>
      <button type="button" disabled={busy} onClick={() => cast(1)} aria-pressed={item.my_vote === 1} aria-label="Upvote" className={btn(item.my_vote === 1)}><ArrowBigUp size={20} aria-hidden /></button>
      <span className="min-w-6 text-center text-sm font-bold text-slate-900" aria-label={`${item.score} points`}>{item.score}</span>
      <button type="button" disabled={busy} onClick={() => cast(-1)} aria-pressed={item.my_vote === -1} aria-label="Downvote" className={btn(item.my_vote === -1)}><ArrowBigDown size={20} aria-hidden /></button>
      {err && <span role="alert" className="sr-only">{err}</span>}
    </div>
  )
}

const Author = ({ a }) => (
  <span className="inline-flex items-center gap-1.5">
    {a?.avatar ? <img src={a.avatar} alt="" className="h-5 w-5 rounded-full object-cover" referrerPolicy="no-referrer" />
      : <span className="grid h-5 w-5 place-items-center rounded-full bg-gold-500 text-[10px] font-bold text-brand-900" aria-hidden>{(a?.name || '?').slice(0, 1).toUpperCase()}</span>}
    <span className="font-semibold text-slate-700">{a?.name || 'Traveller'}</span>
  </span>
)

/* ---------------------------------- board ---------------------------------- */

function Board({ onOpen }) {
  const session = useSession()
  const blocked = useBlocked()
  const [sort, setSort] = useState('hot')
  const [topic, setTopic] = useState('')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [state, setState] = useState({ loading: true, list: [], error: null })
  const [composing, setComposing] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => { const t = setTimeout(() => setTerm(q), 250); return () => clearTimeout(t) }, [q])
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    listQuestions({ sort, topic, q: term })
      .then((list) => alive && setState({ loading: false, list, error: null }))
      .catch((error) => alive && setState({ loading: false, list: [], error }))
    return () => { alive = false }
  }, [sort, topic, term, reload])

  const update = (item) => setState((s) => ({ ...s, list: s.list.map((x) => (x.id === item.id ? { ...x, ...item } : x)) }))
  const signedIn = session?.kind === 'user'

  return (
    <div>
      <Title />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <span className="sr-only">Search questions</span>
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions" className="min-h-12 w-full rounded-2xl border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 outline-none focus:border-gold-500" />
            </label>
            <div role="tablist" aria-label="Sort" className="flex rounded-2xl bg-white p-1 ring-1 ring-slate-300">
              {SORTS.map((s) => (
                <button key={s.id} type="button" role="tab" aria-selected={sort === s.id} onClick={() => setSort(s.id)}
                  className={`min-h-10 rounded-xl px-4 text-sm font-bold ${sort === s.id ? 'bg-brand-800 text-gold-100' : 'text-slate-700 hover:bg-gold-100'}`}>{s.label}</button>
              ))}
            </div>
            <button type="button" onClick={() => (signedIn ? setComposing(true) : signOut())}
              className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-gold-500 px-5 text-sm font-bold text-brand-900 hover:brightness-105">
              <Plus size={18} aria-hidden /> Ask a question
            </button>
          </div>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {[{ id: '', label: 'All topics' }, ...TOPICS].map((t) => (
              <button key={t.id || 'all'} type="button" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}
                className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 ${topic === t.id ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-white text-slate-700 ring-slate-300 hover:ring-gold-400'}`}>{t.label}</button>
            ))}
          </div>

          {composing && <Composer onCancel={() => setComposing(false)} onPosted={(item) => { setComposing(false); onOpen(item.id) }} />}

          {state.loading ? <LoadingState label="Loading questions…" />
            : state.error ? <ErrorState title="Couldn’t load Ask away" message={errorText(state.error)} onRetry={() => setReload((n) => n + 1)} />
            : state.list.length === 0 ? (
              <p className="rounded-3xl bg-white p-6 text-center text-slate-700 ring-1 ring-slate-200">No questions yet{term ? ` for “${term}”` : ''}. Be the first to ask!</p>
            ) : (
              <ul className="space-y-2.5" aria-label="Questions">
                {state.list.filter((item) => !isBlocked(item.author, blocked)).map((item) => (
                  <li key={item.id}>
                    <article className="card-surface flex cursor-pointer gap-3 rounded-3xl bg-white p-3 ring-1 ring-slate-200 transition hover:ring-gold-400 sm:p-4"
                      onClick={() => onOpen(item.id)}>
                      <Votes kind="question" item={item} onChange={update} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded-full bg-gold-100 px-2 py-0.5 font-bold text-brand-800 ring-1 ring-gold-300">{topicLabel(item.topic)}</span>
                          {item.place_name && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-300"><MapPin size={11} aria-hidden />{item.place_name}</span>}
                        </div>
                        <h3 className="mt-1.5 text-lg font-bold leading-snug text-slate-900">
                          <button type="button" className="text-left hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(item.id) }}>{item.title}</button>
                        </h3>
                        {item.body && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.body}</p>}
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <Author a={item.author} />
                          <span>{timeAgo(item.created_at)}</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-800"><MessageCircle size={13} aria-hidden />{item.answers_count} {item.answers_count === 1 ? 'answer' : 'answers'}</span>
                        </p>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            )}
          {blocked.length > 0 && (
            <details className="rounded-2xl bg-white p-3 text-sm ring-1 ring-slate-200" data-testid="hidden-people">
              <summary className="flex min-h-10 cursor-pointer items-center font-semibold text-slate-700">People you hid ({blocked.length})</summary>
              <ul className="mt-1 space-y-1">
                {blocked.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2">
                    <span className="text-slate-800">{b.name}</span>
                    <button type="button" onClick={() => unblockAuthor(b.id)} className="min-h-10 rounded-lg px-3 text-xs font-bold text-brand-800 ring-1 ring-slate-300">Show again</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <Rules />
      </div>
    </div>
  )
}

function Rules() {
  return (
    <aside className="lg:sticky lg:top-20 lg:self-start">
      <div className="rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-5 text-gold-100 ring-1 ring-gold-500/30">
        <p className="flex items-center gap-2 font-serif text-xl text-white"><ShieldCheck size={20} className="text-gold-300" aria-hidden /> Ask away rules</p>
        <ul className="mt-3 space-y-2 text-sm text-gold-100/85">
          <li>Everything is public. There are no private messages.</li>
          <li>Don’t post phone numbers, emails or “DM me”.</li>
          <li>Be kind; answer from your own experience.</li>
          <li>Upvote helpful answers so the best rise to the top.</li>
          <li>Report anything unsafe, rude or spam.</li>
        </ul>
      </div>
    </aside>
  )
}

/* --------------------------------- composer --------------------------------- */

function Composer({ onCancel, onPosted }) {
  const region = useRegion()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [topic, setTopic] = useState('transport')
  const [placeId, setPlaceId] = useState('')
  const [places, setPlaces] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { getAllPlaces().then((p) => setPlaces(p.filter((x) => x.photo || x.website))).catch(() => setPlaces([])) }, [])
  const warning = useMemo(() => contactProblem(`${title} ${body}`), [title, body])

  const submit = async (e) => {
    e.preventDefault()
    if (title.trim().length < 10) return setErr('Write a question of at least 10 characters.')
    if (warning) return setErr(warning)
    setBusy(true); setErr('')
    try {
      const p = places.find((x) => x.id === placeId)
      const item = await askQuestion({ title: title.trim(), body: body.trim(), topic, place_id: placeId, place_name: p?.name || '' })
      onPosted(item)
    } catch (e2) { setErr(errorText(e2)) } finally { setBusy(false) }
  }

  const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-gold-500'
  return (
    <form onSubmit={submit} aria-label="Ask a question" className="card-surface space-y-3 rounded-3xl bg-white p-4 ring-2 ring-gold-400 sm:p-5">
      <label className="block text-sm font-semibold text-slate-800">Your question
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="e.g. Is the Botanical Garden toy train running?" className={`${field} min-h-12`} />
      </label>
      <label className="block text-sm font-semibold text-slate-800">Details <span className="font-normal text-slate-500">(optional)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} placeholder="Add anything that helps people answer: dates, group, needs…" className={`${field} py-2`} />
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm font-semibold text-slate-800">Topic
          <select value={topic} onChange={(e) => setTopic(e.target.value)} className={`${field} min-h-12`}>
            {TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-800">Place <span className="font-normal text-slate-500">(optional)</span>
          <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} className={`${field} min-h-12`}>
            <option value="">{regionLabel(region, 'ask_scope')}</option>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </div>
      {(err || warning) && <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-sm text-[#8c2f39] ring-1 ring-rose-200">{err || warning}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-bold text-gold-100 disabled:opacity-60">
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />} Post question
        </button>
        <button type="button" onClick={onCancel} className="min-h-12 rounded-xl px-4 text-sm font-semibold text-slate-600">Cancel</button>
      </div>
    </form>
  )
}

/* ---------------------------------- thread ---------------------------------- */

function Thread({ id, onBack }) {
  const session = useSession()
  const [state, setState] = useState({ loading: true, data: null, error: null })
  const [reload, setReload] = useState(0)
  const [replyTo, setReplyTo] = useState(null)
  const [flash, setFlash] = useState('')
  const me = myId()

  useEffect(() => {
    let alive = true
    getQuestion(id).then((data) => alive && setState({ loading: false, data, error: null })).catch((error) => alive && setState({ loading: false, data: null, error }))
    return () => { alive = false }
  }, [id, reload])
  useEffect(() => { window.scrollTo(0, 0) }, [id])

  const refresh = () => setReload((n) => n + 1)
  const patchAnswer = (a) => setState((s) => ({
    ...s,
    data: { ...s.data, answers: s.data.answers.map((x) => (x.id === a.id ? { ...x, ...a } : { ...x, replies: (x.replies || []).map((r) => (r.id === a.id ? { ...r, ...a } : r)) })) },
  }))
  const blocked = useBlocked()
  const hidePerson = (author) => { blockAuthor(author); setFlash(`Hidden: posts from ${author?.name || 'this person'} won't show on this device. Undo in the question list.`) }
  const report = async (kind, itemId) => { await reportPost(kind, itemId, 'reported by a reader').catch(() => {}); setFlash('Thanks, our team will review it.') }
  const remove = async (kind, itemId) => {
    try { await deletePost(kind, itemId, id); if (kind === 'question') onBack(); else refresh() } catch (e) { setFlash(errorText(e)) }
  }

  const back = <button type="button" onClick={onBack} className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-800 hover:bg-gold-100"><ArrowLeft size={17} aria-hidden /> All questions</button>
  if (state.loading) return <div>{back}<LoadingState label="Loading the discussion…" /></div>
  if (state.error) return <div>{back}<ErrorState title="Couldn’t open this question" message={errorText(state.error)} onRetry={refresh} /></div>

  const { question: qn, answers } = state.data
  const signedIn = session?.kind === 'user'
  const Actions = ({ kind, item }) => (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={() => report(kind, item.id)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"><Flag size={12} aria-hidden /> Report</button>
      {item.author?.id && item.author.id !== me && <button type="button" onClick={() => hidePerson(item.author)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100"><EyeOff size={12} aria-hidden /> Hide this person</button>}
      {me && item.author?.id === me && <button type="button" onClick={() => remove(kind, item.id)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[#8c2f39] hover:bg-rose-50"><Trash2 size={12} aria-hidden /> Delete</button>}
    </span>
  )

  return (
    <div>
      {back}
      <article className="card-surface flex gap-3 rounded-3xl bg-white p-4 ring-1 ring-slate-200 sm:p-5" aria-label="Question">
        <Votes kind="question" item={qn} onChange={(x) => setState((s) => ({ ...s, data: { ...s.data, question: x } }))} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-gold-100 px-2 py-0.5 font-bold text-brand-800 ring-1 ring-gold-300">{topicLabel(qn.topic)}</span>
            {qn.place_name && <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-300"><MapPin size={11} aria-hidden />{qn.place_name}</span>}
          </div>
          <h1 className="mt-2 text-[26px] leading-tight text-slate-900">{qn.title}</h1>
          {qn.body && <p className="mt-2 whitespace-pre-line text-[15px] text-slate-700">{qn.body}</p>}
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500"><Author a={qn.author} /><span>{timeAgo(qn.created_at)}</span><Actions kind="question" item={qn} /></p>
        </div>
      </article>
      {flash && <p role="status" className="mt-3 rounded-xl bg-gold-100 p-2.5 text-sm text-brand-900 ring-1 ring-gold-300">{flash}</p>}

      <h2 className="mt-6 text-xl text-slate-900">{answers.length} {answers.length === 1 ? 'answer' : 'answers'}</h2>
      <ol className="mt-3 space-y-3" aria-label="Answers">
        {answers.filter((a) => !isBlocked(a.author, blocked)).map((a) => (
          <li key={a.id} className="rounded-3xl bg-white p-3 ring-1 ring-slate-200 sm:p-4">
            <div className="flex gap-3">
              <Votes kind="answer" item={a} onChange={patchAnswer} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500"><Author a={a.author} /><span>{timeAgo(a.created_at)}</span></p>
                <p className="mt-1.5 whitespace-pre-line text-[15px] text-slate-800">{a.body}</p>
                <p className="mt-1 flex items-center gap-1">
                  <button type="button" onClick={() => (signedIn ? setReplyTo(replyTo === a.id ? null : a.id) : signOut())} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold text-brand-800 hover:bg-gold-100"><CornerDownRight size={13} aria-hidden /> Reply</button>
                  <Actions kind="answer" item={a} />
                </p>
                {(a.replies || []).length > 0 && (
                  <ul className="mt-2 space-y-2 border-l-2 border-gold-300 pl-3" aria-label="Replies">
                    {a.replies.filter((r) => !isBlocked(r.author, blocked)).map((r) => (
                      <li key={r.id} className="flex gap-2">
                        <Votes kind="answer" item={r} onChange={patchAnswer} vertical={false} />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500"><Author a={r.author} /><span>{timeAgo(r.created_at)}</span><Actions kind="answer" item={r} /></p>
                          <p className="mt-0.5 whitespace-pre-line text-sm text-slate-800">{r.body}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {replyTo === a.id && <Reply questionId={id} parentId={a.id} onDone={() => { setReplyTo(null); refresh() }} />}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-5">
        {signedIn ? <Reply questionId={id} onDone={refresh} />
          : <button type="button" onClick={signOut} className="min-h-12 rounded-xl bg-gold-500 px-5 text-sm font-bold text-brand-900">Sign in to answer</button>}
      </div>
    </div>
  )
}

function Reply({ questionId, parentId = null, onDone }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const warning = contactProblem(text)
  const submit = async (e) => {
    e.preventDefault()
    if (text.trim().length < 2) return setErr('Write something first.')
    if (warning) return setErr(warning)
    setBusy(true); setErr('')
    try { await answer(questionId, text.trim(), parentId); setText(''); onDone?.() } catch (e2) { setErr(errorText(e2)) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} aria-label={parentId ? 'Write a reply' : 'Write an answer'} className={parentId ? 'mt-2' : 'card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200'}>
      {!parentId && <p className="mb-2 font-semibold text-slate-900">Your answer</p>}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={parentId ? 2 : 4} maxLength={2000}
        aria-label={parentId ? 'Reply' : 'Your answer'} placeholder={parentId ? 'Write a public reply…' : 'Share what you know. It will be public.'}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-gold-500" />
      {(err || warning) && <p role="alert" className="mt-2 rounded-xl bg-rose-50 p-2.5 text-sm text-[#8c2f39] ring-1 ring-rose-200">{err || warning}</p>}
      <button type="submit" disabled={busy} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-800 px-4 text-sm font-bold text-gold-100 disabled:opacity-60">
        {busy && <Loader2 size={15} className="animate-spin" aria-hidden />} {parentId ? 'Reply' : 'Post answer'}
      </button>
    </form>
  )
}
