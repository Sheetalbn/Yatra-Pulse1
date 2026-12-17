// Trust-weighted community reports (from the Yatra Pulse abstract):
// each report is weighed by how recent it is, the reporter's trust score and
// whether other people are saying the same thing, before it changes what
// everyone else sees. Pure functions, no UI.

export const VERIFY_THRESHOLD = 1.5 // summed weight needed to change public data
export const RECENCY_HALF_LIFE_H = 48
export const RELIABILITY_HALF_LIFE_D = 30
export const DEFAULT_REPORTER_TRUST = 0.55 // new guest reporter

const HOUR = 3600 * 1000
const DAY = 24 * HOUR

export function recencyWeight(createdAt, now = Date.now()) {
  const ageH = Math.max(0, (now - new Date(createdAt).getTime()) / HOUR)
  return Math.pow(0.5, ageH / RECENCY_HALF_LIFE_H)
}

/** Weight of a single report (0–1). */
export function reportWeight(report, now = Date.now()) {
  const trust = report.reporter_trust ?? DEFAULT_REPORTER_TRUST
  const gpsBonus = report.gps_accuracy_m != null && report.gps_accuracy_m <= 50 ? 1.1 : 1
  const photoBonus = report.photo_preview_url ? 1.1 : 1
  return Math.min(1, recencyWeight(report.created_at, now) * trust * gpsBonus * photoBonus)
}

/**
 * Summarise all reports for one target + issue.
 * → { count, weight, verified, remaining_reports }
 */
export function summarizeReports(reports, targetId, issue, now = Date.now()) {
  const same = reports.filter((r) => r.target_id === targetId && r.issue === issue && now - new Date(r.created_at).getTime() < 7 * DAY)
  const weight = same.reduce((s, r) => s + reportWeight(r, now), 0)
  const verified = weight >= VERIFY_THRESHOLD
  const avg = same.length ? weight / same.length : DEFAULT_REPORTER_TRUST
  const remaining = verified ? 0 : Math.max(1, Math.ceil((VERIFY_THRESHOLD - weight) / Math.max(avg, 0.3)))
  return { count: same.length, weight: Math.round(weight * 100) / 100, verified, remaining_reports: remaining }
}

/** Progress (0–100) of one issue towards verification. */
export const verifyProgress = (summary) => Math.min(100, Math.round((summary.weight / VERIFY_THRESHOLD) * 100))

/** Status of every issue reported for one target. */
export function reportStatusFor(reports, targetId, now = Date.now()) {
  const mine = reports.filter((r) => r.target_id === targetId)
  const issues = [...new Set(mine.map((r) => r.issue))].map((issue) => {
    const s = summarizeReports(reports, targetId, issue, now)
    return { issue, ...s, progress: verifyProgress(s) }
  })
  const paid = mine.map((r) => r.reported_inr).filter((n) => Number.isFinite(n) && n > 0)
  return {
    count: mine.length,
    issues,
    latest: [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3),
    reported_prices: paid.length,
    avg_reported_inr: paid.length ? Math.round(paid.reduce((a, b) => a + b, 0) / paid.length) : null,
  }
}

/** Apply verified community reports to places (closed / ramp broken). */
export function applyReportsToPlaces(places, reports = [], now = Date.now()) {
  return places.map((p) => {
    const mine = reports.filter((r) => r.target_type === 'place' && r.target_id === p.id)
    if (!mine.length) return { ...p, report_count: 0 }
    const next = { ...p, report_count: mine.length }
    if (summarizeReports(reports, p.id, 'closed', now).verified) {
      Object.assign(next, { community_closed: true, data_status: 'community', source_label: 'Community reports (trust-weighted)' })
    }
    if (summarizeReports(reports, p.id, 'broken_ramp', now).verified) {
      next.accessibility = { ...next.accessibility, wheelchair: 'no', step_free_entry: false }
      Object.assign(next, { data_status: 'community', source_label: 'Community reports (trust-weighted)' })
    }
    return next
  })
}

/** Reliability decays with days since last_verified_at. */
export function effectiveReliability(facility, now = Date.now()) {
  const base = facility.reliability_score ?? 0.5
  if (!facility.last_verified_at) return Math.round(base * 50) / 100
  const days = Math.max(0, (now - new Date(facility.last_verified_at).getTime()) / DAY)
  return Math.max(0.1, Math.round(base * Math.pow(0.5, days / RELIABILITY_HALF_LIFE_D) * 100) / 100)
}

/**
 * Apply verified community reports to facilities.
 * 'closed' → is_open false; 'broken_ramp' → wheelchair false; status becomes 'community'.
 */
export function applyReportsToFacilities(facilities, reports = [], now = Date.now()) {
  return facilities.map((f) => {
    const mine = reports.filter((r) => r.target_type === 'facility' && r.target_id === f.id)
    const next = { ...f, base_report_count: f.report_count || 0, report_count: (f.report_count || 0) + mine.length }
    const closed = summarizeReports(reports, f.id, 'closed', now)
    const ramp = summarizeReports(reports, f.id, 'broken_ramp', now)
    if (closed.verified) Object.assign(next, { is_open: false, data_status: 'community', source_label: 'Community reports (trust-weighted)' })
    if (ramp.verified) {
      next.accessibility = { ...next.accessibility, wheelchair: false }
      Object.assign(next, { data_status: 'community', source_label: 'Community reports (trust-weighted)' })
    }
    next.reliability_effective = effectiveReliability(next, now)
    return next
  })
}
