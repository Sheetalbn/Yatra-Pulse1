// Access needs. A traveller (or group member) can pick SEVERAL needs at once,
// e.g. ['wheelchair', 'parent']. An empty array means "Standard".
// Senior and Visual Assist are one combined need: 'senior_visual'.

export const NEEDS = [
  { id: 'wheelchair', label: 'Wheelchair', short: 'Wheelchair' },
  { id: 'senior_visual', label: 'Senior & Visual Assist', short: 'Senior/Visual' },
  { id: 'parent', label: 'Parents + Baby', short: 'Parents + Baby' },
]

// Kept so older saved data ('senior', 'visual', 'none') still loads.
const LEGACY = { senior: 'senior_visual', visual: 'senior_visual', none: null }

/** Normalise a string, array or nothing into a clean array of need ids. */
export function toNeeds(profile) {
  const list = Array.isArray(profile) ? profile : profile ? [profile] : []
  const out = []
  for (const raw of list) {
    const id = raw in LEGACY ? LEGACY[raw] : raw
    if (id && NEEDS.some((n) => n.id === id) && !out.includes(id)) out.push(id)
  }
  return out
}

export const hasNeed = (profile, id) => toNeeds(profile).includes(id)
export const isStandard = (profile) => toNeeds(profile).length === 0

/** "Standard", "Wheelchair", "Wheelchair + Parents + Baby"… */
export function needsLabel(profile, { short = false } = {}) {
  const ids = toNeeds(profile)
  if (!ids.length) return 'Standard'
  return ids.map((id) => NEEDS.find((n) => n.id === id)[short ? 'short' : 'label']).join(' + ')
}
