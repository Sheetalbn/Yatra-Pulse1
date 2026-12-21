// Structured accessibility facts (Improvements plan §1.2–1.4, §4.1).
//
// Instead of one "accessible: yes/no", every place has a list of specific, observable facts.
// Each fact says what is known (yes / no / partly / not known), who said so, when it was seen,
// how sure we are, and whether it is still fresh. Missing data is always "Not known": it is
// never turned into "accessible" or "not accessible".
//
// Pure functions, no UI. All dates are ISO strings; `now` is injectable for tests.

const DAY = 24 * 3600 * 1000

/** The taxonomy. `temporary` facts (a lift working, a ramp's condition) go stale much faster. */
export const ACCESS_ATTRIBUTES = [
  { key: 'step_free_entrance', label: 'Step-free entrance', group: 'Getting in', temporary: false, help: 'Can you get in without any step?' },
  { key: 'ramp', label: 'Ramp', group: 'Getting in', temporary: true, help: 'Is there a ramp? Gradient, width and condition if known.' },
  { key: 'door_width', label: 'Wide door (80 cm or more)', group: 'Getting in', temporary: false, help: 'Main door at least 80 cm clear width.' },
  { key: 'parking_dropoff', label: 'Accessible parking or drop-off', group: 'Getting in', temporary: false, help: 'A spot to park or be dropped off close to the entrance.' },
  { key: 'lift', label: 'Lift (and working)', group: 'Inside', temporary: true, help: 'Is there a lift, and is it working now?' },
  { key: 'circulation', label: 'Room to move inside', group: 'Inside', temporary: false, help: 'Level paths and enough space to turn a wheelchair.' },
  { key: 'seating', label: 'Seating or accessible tables', group: 'Inside', temporary: false, help: 'Places to sit, or tables/counters at wheelchair height.' },
  { key: 'accessible_toilet', label: 'Accessible toilet', group: 'Facilities', temporary: true, help: 'Step-free toilet with grab bars and space to turn.' },
  { key: 'shade', label: 'Shade', group: 'Facilities', temporary: false, help: 'Shade to rest out of the sun.' },
  { key: 'visual_support', label: 'Visual support', group: 'Senses and understanding', temporary: false, help: 'Tactile paths, braille, large print or good lighting.' },
  { key: 'hearing_support', label: 'Hearing support', group: 'Senses and understanding', temporary: false, help: 'Written or visual information, induction loop, quiet area.' },
  { key: 'quiet_space', label: 'Quiet, low-stimulus time or space', group: 'Senses and understanding', temporary: false, help: 'A calm time or place, helpful for sensory or cognitive needs.' },
]
export const ATTRIBUTE_BY_KEY = Object.fromEntries(ACCESS_ATTRIBUTES.map((a) => [a.key, a]))
export const ATTRIBUTE_GROUPS = [...new Set(ACCESS_ATTRIBUTES.map((a) => a.group))]

export const VALUE_LABEL = { yes: 'Yes', no: 'No', partial: 'Partly', unknown: 'Not known' }

/** How long a fact stays "Current" after it was last seen or confirmed. */
export const FRESH_DAYS = { permanent: 365, temporary: 30 }

/** How much each kind of source is trusted before confirmations. Nothing here is "certified". */
export const SOURCE_TRUST = {
  official: 0.85, // published by the place or a public authority
  team_survey: 0.75, // seen in person by the Yatra Pulse team
  community: 0.5, // one traveller's report
  estimate: 0.3, // team estimate, not seen in person
}
export const SOURCE_LABEL = {
  official: 'Official information',
  team_survey: 'Yatra Pulse team visit',
  community: 'Traveller report',
  estimate: 'Team estimate (not seen in person)',
}

export const FRESHNESS = {
  current: { label: 'Current', help: 'Seen or confirmed recently.' },
  needs_reconfirmation: { label: 'Needs reconfirmation', help: 'Not confirmed recently. It may have changed.' },
  outdated: { label: 'Outdated', help: 'Not confirmed for a long time. Treat it as unknown.' },
  disputed: { label: 'Disputed', help: 'Recent reports disagree. Check before you go.' },
  unverified: { label: 'Unverified', help: 'Only one report or an estimate so far.' },
}

const daysBetween = (a, b) => (new Date(b).getTime() - new Date(a).getTime()) / DAY

/** When a fact stops being current: observed (or last confirmed) date + its freshness window. */
export function expiresAt(fact) {
  const attr = ATTRIBUTE_BY_KEY[fact.key]
  const days = attr?.temporary ? FRESH_DAYS.temporary : FRESH_DAYS.permanent
  const base = fact.verified_at || fact.observed_at
  return base ? new Date(new Date(base).getTime() + days * DAY).toISOString() : null
}

/** Freshness status of one fact. */
export function freshness(fact, now = Date.now()) {
  if (fact.value === 'unknown') return 'unverified'
  if ((fact.disputes || 0) > 0 && (fact.disputes || 0) >= (fact.confirmations || 0)) return 'disputed'
  const exp = expiresAt(fact)
  if (exp) {
    const late = daysBetween(exp, now)
    const attr = ATTRIBUTE_BY_KEY[fact.key]
    const window = attr?.temporary ? FRESH_DAYS.temporary : FRESH_DAYS.permanent
    if (late > window) return 'outdated'
    if (late > 0) return 'needs_reconfirmation'
  }
  if (fact.source_type === 'estimate' || (fact.source_type === 'community' && (fact.confirmations || 0) < 2)) return 'unverified'
  return 'current'
}

/**
 * Confidence 0–1: source trust, raised by independent confirmations, lowered by disputes and age.
 * Age halves confidence over one freshness window (faster for lifts and ramps).
 */
export function confidence(fact, now = Date.now()) {
  if (fact.value === 'unknown') return 0
  const base = SOURCE_TRUST[fact.source_type] ?? SOURCE_TRUST.estimate
  const conf = Math.min(0.95, base + 0.08 * (fact.confirmations || 0))
  const disputed = Math.max(0, conf - 0.2 * (fact.disputes || 0))
  const seen = fact.verified_at || fact.observed_at
  if (!seen) return Math.round(disputed * 50) / 100
  const attr = ATTRIBUTE_BY_KEY[fact.key]
  const window = attr?.temporary ? FRESH_DAYS.temporary : FRESH_DAYS.permanent
  const age = Math.max(0, daysBetween(seen, now))
  return Math.round(disputed * Math.pow(0.5, age / window) * 100) / 100
}

export const confidenceLabel = (c) => (c >= 0.65 ? 'High' : c >= 0.4 ? 'Medium' : c > 0 ? 'Low' : 'None')

/** Unknown fact for an attribute. */
const unknownFact = (key) => ({ key, value: 'unknown', source_type: null, observed_at: null, confirmations: 0, disputes: 0, history: [] })

/**
 * Turn the older, coarse place fields into facts — only what they actually say.
 * Seed data is a team estimate, so every derived fact is source "estimate" (Unverified).
 */
export function factsFromLegacy(place = {}) {
  const a = place.accessibility || {}
  const seen = place.last_verified_at || place.updated_at || null
  if (place.type) {
    // Facilities: their seed fields default to false, so only `true` is a real claim.
    const out = {}
    const yes = (key, detail) => {
      out[key] = { key, value: 'yes', detail: detail || '', source_type: 'estimate', source_label: place.source_label || SOURCE_LABEL.estimate, observed_at: seen, confirmations: 0, disputes: 0, history: [] }
    }
    if (a.wheelchair) yes('step_free_entrance')
    if (a.wheelchair && place.type === 'wheelchair_toilet') yes('accessible_toilet')
    if (a.seating) yes('seating')
    if (a.shaded) yes('shade')
    if (a.audio_or_tactile) yes('visual_support', 'Audio or tactile information')
    return out
  }
  const out = {}
  const set = (key, value, detail) => {
    out[key] = { key, value, detail: detail || '', source_type: 'estimate', source_label: place.source_label || SOURCE_LABEL.estimate, observed_at: seen, confirmations: 0, disputes: 0, history: [] }
  }
  if (a.step_free_entry === true) set('step_free_entrance', 'yes')
  else if (a.step_free_entry === false) set('step_free_entrance', 'no')
  if (a.seating === true) set('seating', 'yes')
  else if (a.seating === false) set('seating', 'no')
  if (a.shade === true || a.shaded === true) set('shade', 'yes')
  else if (a.shade === false) set('shade', 'no')
  if (a.audio_or_tactile === true) set('visual_support', 'yes', 'Audio or tactile information')
  if (a.wheelchair === 'partial') set('circulation', 'partial', 'Some areas are hard to reach in a wheelchair')
  return out
}

/**
 * All facts for a place, in taxonomy order: explicit `access_facts` win over legacy fields, then
 * the traveller's own observations (confirm / report a change) are applied on top, keeping history.
 */
export function placeFacts(place = {}, observations = [], now = Date.now()) {
  const legacy = factsFromLegacy(place)
  const explicit = Object.fromEntries((place.access_facts || []).map((f) => [f.key, { confirmations: 0, disputes: 0, history: [], ...f }]))
  const facts = ACCESS_ATTRIBUTES.map((attr) => ({ ...(explicit[attr.key] || legacy[attr.key] || unknownFact(attr.key)) }))
  const byKey = Object.fromEntries(facts.map((f) => [f.key, f]))

  const mine = observations.filter((o) => o.place_id === place.id).sort((x, y) => x.observed_at.localeCompare(y.observed_at))
  for (const o of mine) {
    const f = byKey[o.attribute]
    if (!f) continue
    f.history = [...(f.history || []), { value: o.value, note: o.note || '', observed_at: o.observed_at, source_type: 'community', kind: o.kind, has_photo: Boolean(o.has_photo), detail: o.detail || null, moderation: o.moderation || 'none', id: o.id }]
    // Only independent confirmations count: the same person confirming twice counts once.
    f.confirmers = f.confirmers || new Set()
    const who = o.reporter_id || o.id
    if (o.kind === 'confirm' && o.value === f.value) {
      if (f.confirmers.has(who)) continue
      f.confirmers.add(who)
      f.confirmations = (f.confirmations || 0) + 1
      f.verified_at = o.observed_at
    } else if (f.value === 'unknown') {
      // nothing was known before: the report becomes the (unverified) fact
      Object.assign(f, { value: o.value, detail: [o.note, detailText(o.detail)].filter(Boolean).join(' · '), source_type: 'community', source_label: SOURCE_LABEL.community, observed_at: o.observed_at, confirmations: 0, disputes: 0, pending_review: o.moderation === 'pending' })
    } else if (o.value !== f.value) {
      // someone says it changed: keep the old fact, mark it disputed, show the new claim
      f.disputes = (f.disputes || 0) + 1
      f.reported_change = { value: o.value, note: o.note || '', observed_at: o.observed_at, detail: o.detail || null, moderation: o.moderation || 'none' }
    }
  }
  return facts.map(({ confirmers, ...f }) => { // eslint-disable-line no-unused-vars
    const status = freshness(f, now)
    const c = confidence(f, now)
    return {
      ...f,
      label: ATTRIBUTE_BY_KEY[f.key].label,
      group: ATTRIBUTE_BY_KEY[f.key].group,
      help: ATTRIBUTE_BY_KEY[f.key].help,
      expires_at: expiresAt(f),
      status,
      confidence: c,
      confidence_label: confidenceLabel(c),
      // an outdated fact is shown, but must not be relied on as if known
      usable: f.value !== 'unknown' && status !== 'outdated',
    }
  })
}

/** Most recent date any fact for the place was seen or confirmed (for "Last confirmed"). */
export function lastConfirmed(facts = []) {
  const dates = facts.flatMap((f) => [f.verified_at, f.observed_at, ...(f.history || []).map((h) => h.observed_at)]).filter(Boolean).sort()
  return dates.length ? dates[dates.length - 1] : null
}

/**
 * How the place lines up with the traveller's chosen requirements. Never a yes/no verdict:
 * met / not met / not known, counted separately.
 */
export function matchRequirements(facts = [], requirements = []) {
  const want = facts.filter((f) => requirements.includes(f.key))
  const met = want.filter((f) => f.usable && f.value === 'yes')
  const partly = want.filter((f) => f.usable && f.value === 'partial')
  const notMet = want.filter((f) => f.usable && f.value === 'no')
  const unknown = want.filter((f) => !f.usable)
  return { total: want.length, met, partly, notMet, unknown }
}

/** A new observation, ready to store or send. `id` doubles as the idempotency key. */
/** Structured details a traveller can add for some facts (plan §1.2). */
export const DETAIL_FIELDS = {
  ramp: [
    { key: 'gradient', label: 'Slope', options: ['Gentle', 'Moderate', 'Steep'] },
    { key: 'width', label: 'Width', options: ['Wide (90 cm or more)', 'Narrow'] },
    { key: 'condition', label: 'Condition', options: ['Good', 'Damaged', 'Blocked'] },
  ],
  door_width: [{ key: 'width_cm', label: 'Door width (cm)', type: 'number' }],
  lift: [{ key: 'status', label: 'Lift status', options: ['Working', 'Out of order', 'No lift'] }],
  accessible_toilet: [{ key: 'details', label: 'Details', options: ['Grab bars', 'Room to turn', 'Both', 'Neither'] }],
}
export const detailText = (d) => (d && typeof d === 'object' ? Object.entries(d).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k.replace('_cm', '').replace('_', ' ')}: ${v}${k.endsWith('_cm') ? ' cm' : ''}`).join(' · ') : '')

/** Facts that can strand someone if wrong: a change to these goes to a moderator first (plan §1.4). */
export const SAFETY_CRITICAL = new Set(['step_free_entrance', 'ramp', 'door_width', 'lift', 'accessible_toilet'])
export const needsModeration = (attribute, kind, currentValue) =>
  kind === 'change' && (SAFETY_CRITICAL.has(attribute) || (currentValue && currentValue !== 'unknown'))

/** Basic abuse controls on the device: one report per fact per person per day, 20 a day in total. */
export const DAILY_LIMIT = 20
export function reportAllowed(observations = [], { reporterId, placeId, attribute, now = Date.now() }) {
  const day = observations.filter((o) => o.reporter_id === reporterId && now - new Date(o.submitted_at).getTime() < 24 * 3600 * 1000)
  if (day.length >= DAILY_LIMIT) return { ok: false, reason: `You have sent ${DAILY_LIMIT} reports today. Thank you! Please try again tomorrow.` }
  if (day.some((o) => o.place_id === placeId && o.attribute === attribute)) return { ok: false, reason: 'You already reported this fact today. Others can now confirm it.' }
  return { ok: true }
}

export function makeObservation({ placeId, attribute, value, kind = 'change', note = '', hasPhoto = false, detail = null, reporterId = null, currentValue = null, now = new Date() }) {
  if (!ATTRIBUTE_BY_KEY[attribute]) throw new Error('Unknown accessibility attribute')
  if (!['yes', 'no', 'partial'].includes(value)) throw new Error('Choose yes, no or partly')
  const id = `obs-${placeId}-${attribute}-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  return {
    id,
    place_id: placeId,
    attribute,
    value,
    kind, // 'confirm' (still true) or 'change'
    note: String(note || '').slice(0, 280),
    has_photo: Boolean(hasPhoto),
    detail: detail && Object.keys(detail).length ? detail : null,
    reporter_id: reporterId,
    moderation: needsModeration(attribute, kind, currentValue) ? 'pending' : 'none',
    observed_at: now.toISOString(),
    submitted_at: now.toISOString(),
  }
}

/** Requirement presets for the quick need chips, so the chips and the detailed profile agree. */
export const NEED_REQUIREMENTS = {
  wheelchair: ['step_free_entrance', 'ramp', 'door_width', 'accessible_toilet', 'circulation'],
  senior_visual: ['seating', 'visual_support', 'shade'],
  parent: ['step_free_entrance', 'circulation', 'shade'],
}

/**
 * What travellers reported about one place, summarised by fixed rules (plan §6.2). Same rules as the
 * backend's /api/access/summary: this place only, not rejected, within the freshness window, one report
 * per person and fact, newest and photo-backed first. Every sentence cites report ids and dates.
 * Disagreeing reports give "reports disagree", never a guess.
 */
export function summarizeObservations(placeId, observations = [], now = Date.now()) {
  const windowDays = (key) => (ATTRIBUTE_BY_KEY[key]?.temporary ? FRESH_DAYS.temporary : FRESH_DAYS.permanent)
  const seen = new Set()
  const evidence = observations
    .filter((o) => o.place_id === placeId && o.moderation !== 'rejected' && ATTRIBUTE_BY_KEY[o.attribute])
    .filter((o) => now - Date.parse(o.observed_at) <= windowDays(o.attribute) * DAY && Date.parse(o.observed_at) <= now + 300000)
    .sort((a, b) => Number(Boolean(b.has_photo)) - Number(Boolean(a.has_photo)) || b.observed_at.localeCompare(a.observed_at))
    .filter((o) => {
      const k = `${o.reporter_id || o.id}|${o.attribute}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, 12)
  if (!evidence.length) return { insufficient: true, sentences: [], count: 0 }
  const byAttr = {}
  for (const o of evidence) (byAttr[o.attribute] ||= []).push(o)
  const sentences = Object.entries(byAttr).map(([key, list]) => {
    const values = new Set(list.map((o) => o.value))
    const label = ATTRIBUTE_BY_KEY[key].label
    const citations = list.map((o) => ({ id: o.id, observed_at: o.observed_at.slice(0, 10), photo: Boolean(o.has_photo) }))
    if (values.size > 1) return { key, conflict: true, text: `${label}: reports disagree. Check before you go.`, citations }
    const v = list[0].value
    return { key, conflict: false, text: `${label}: ${VALUE_LABEL[v].toLowerCase()} (${list.length} report${list.length > 1 ? 's' : ''}${list.some((o) => o.moderation === 'pending') ? ', not reviewed yet' : ''}).`, citations }
  })
  return { insufficient: sentences.every((s) => s.conflict), sentences, count: evidence.length }
}
