// Group Swipe rules (WEB_CONTEXT 6d). Pure functions, no UI.
import { placeMeetsProfile } from './mobilityRules.js'
import { needsLabel } from './needs.js'

/** Merge two group states (members + swipes). Later swipes win. */
export function mergeGroup(a, b) {
  if (!a) return a // group was left; ignore late messages
  if (!b) return a
  const swipes = { ...a.swipes }
  for (const [mid, s] of Object.entries(b.swipes || {})) swipes[mid] = { ...(swipes[mid] || {}), ...s }
  return { ...a, members: { ...a.members, ...b.members }, swipes }
}

/**
 * A place is a MATCH only if every member swiped right AND it meets every member's preset.
 * → { matches: [place], notMatches: [{ place, reasons: [string] }] }
 */
export function computeGroupMatches(places, group) {
  const members = Object.entries(group?.members || {})
  if (!members.length) return { matches: [], notMatches: [] }
  const matches = []
  const notMatches = []

  for (const place of places) {
    const votes = members.map(([id]) => group.swipes?.[id]?.[place.id])
    const anyRight = votes.includes('right')
    if (!anyRight) continue // nobody liked it, not interesting

    const reasons = []
    members.forEach(([, m], i) => {
      if (votes[i] === 'left') reasons.push(`${m.name} skipped it`)
      else if (!votes[i]) reasons.push(`waiting for ${m.name} to swipe`)
      const fit = placeMeetsProfile(place, m.needs ?? m.preset)
      if (!fit.ok) reasons.push(`${fit.reason} for ${m.name} (${needsLabel(m.needs ?? m.preset)})`)
    })

    if (!reasons.length) matches.push(place)
    else notMatches.push({ place, reasons })
  }
  return { matches, notMatches }
}
