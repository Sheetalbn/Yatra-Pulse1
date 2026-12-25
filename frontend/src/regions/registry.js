// Region packs (destinations). The packs are JSON in the repo-root regions/ folder, shared with the
// backend; see regions/README.md and regions/schema/region-pack.schema.json.
// A pack is a destination only: trip type and travel month are chosen separately.
// This module has no other app imports, so config and rules can use it without import cycles.
import index from '../../../regions/index.json' with { type: 'json' }
import puducherry from '../../../regions/puducherry/region.json' with { type: 'json' }
import chennai from '../../../regions/chennai/region.json' with { type: 'json' }
import mahabalipuram from '../../../regions/mahabalipuram/region.json' with { type: 'json' }
import madurai from '../../../regions/madurai/region.json' with { type: 'json' }
import rameswaram from '../../../regions/rameswaram/region.json' with { type: 'json' }
import kanyakumari from '../../../regions/kanyakumari/region.json' with { type: 'json' }
import ooty from '../../../regions/ooty/region.json' with { type: 'json' }
import kodaikanal from '../../../regions/kodaikanal/region.json' with { type: 'json' }
import thanjavur from '../../../regions/thanjavur/region.json' with { type: 'json' }
import coimbatore from '../../../regions/coimbatore/region.json' with { type: 'json' }
import yercaud from '../../../regions/yercaud/region.json' with { type: 'json' }
import courtallam from '../../../regions/courtallam/region.json' with { type: 'json' }

const PACKS = { puducherry, chennai, mahabalipuram, madurai, rameswaram, kanyakumari, ooty, kodaikanal, thanjavur, coimbatore, yercaud, courtallam }

export const REGION_INDEX = index
export const DEFAULT_REGION_ID = index.default_region // 'puducherry'
export const VERIFICATIONS = ['verified', 'community', 'unverified', 'sample', 'not_known']
export const DATASETS = ['places', 'facilities', 'menus', 'benchmarks', 'tariffs', 'transport', 'bus_routes', 'areas', 'accessibility', 'barriers', 'community', 'climate']

/** The pack for an id, or null for an unknown id (never another region's pack). */
export const getPack = (id) => (Object.prototype.hasOwnProperty.call(PACKS, id) ? PACKS[id] : null)
/** Every pack, in the order of regions/index.json. */
export const allPacks = () => index.regions.map((r) => PACKS[r.id]).filter(Boolean)
export const defaultPack = () => PACKS[DEFAULT_REGION_ID]
export const isLive = (pack) => pack?.status === 'live'

/** Labels: the pack's own text first (Puducherry keeps its exact wording), else a plain default. */
export function regionLabel(pack, key) {
  const own = pack?.labels?.[key]
  if (own) return own
  const n = pack?.name || 'this region'
  return {
    discover_title: `Discover ${n}`,
    clock_place: n,
    ask_scope: `Anywhere in ${n}`,
    sample_bill: `Or try a sample ${n} bill`,
    pilot_note: `Region: ${n}`,
    fallback_area: n,
    start_place: `${n} centre`,
  }[key] ?? n
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
function checkProvenance(p, where, errors) {
  if (!p || typeof p !== 'object') return errors.push(`${where}: provenance missing`)
  if (!('source' in p)) errors.push(`${where}: provenance.source missing`)
  if (!DATE.test(p.as_of || '')) errors.push(`${where}: provenance.as_of must be YYYY-MM-DD`)
  if (!VERIFICATIONS.includes(p.verification)) errors.push(`${where}: provenance.verification "${p.verification}" is not one of ${VERIFICATIONS.join(', ')}`)
}

/**
 * Checks a pack against the rules of regions/schema/region-pack.schema.json that the app depends on.
 * → list of problems (empty when the pack is fine). The backend runs the full schema.
 */
export function validatePack(p) {
  const e = []
  if (!p || typeof p !== 'object') return ['not an object']
  for (const k of ['schema_version', 'pack_version', 'id', 'name', 'status', 'kind', 'state', 'district', 'aliases', 'timezone', 'currency', 'languages', 'map', 'labels', 'datasets']) if (!(k in p)) e.push(`${k} missing`)
  if (!/^1\.\d+\.\d+$/.test(p.schema_version || '')) e.push('schema_version must be 1.x.y')
  if (!/^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(p.pack_version || '')) e.push('pack_version must be YYYY.MM.DD')
  if (!['live', 'planned'].includes(p.status)) e.push('status must be live or planned')
  if (p.timezone !== 'Asia/Kolkata') e.push('timezone must be Asia/Kolkata (the clock supports one time zone)')
  const m = p.map || {}
  const [[s, w] = [], [n, ea] = []] = m.bounds || []
  if (!(Number.isFinite(m.center?.lat) && Number.isFinite(m.center?.lng))) e.push('map.center missing')
  else if (!(s < m.center.lat && m.center.lat < n && w < m.center.lng && m.center.lng < ea)) e.push('map.center must lie inside map.bounds')
  if (!Number.isInteger(m.zoom) || m.zoom < 10 || m.zoom > 18) e.push('map.zoom must be 10–18')
  checkProvenance(m.provenance, 'map', e)
  checkProvenance(p.languages?.provenance, 'languages', e)
  for (const d of DATASETS) {
    const ds = p.datasets?.[d]
    if (!ds) { e.push(`datasets.${d} missing`); continue }
    if (!['available', 'partial', 'sample', 'not_known'].includes(ds.status)) e.push(`datasets.${d}.status invalid`)
    checkProvenance(ds.provenance, `datasets.${d}`, e)
  }
  if (p.transport) checkProvenance(p.transport.provenance, 'transport', e)
  if (p.booking) checkProvenance(p.booking.provenance, 'booking', e)
  if (p.status === 'live' && p.datasets?.places?.status === 'not_known') e.push('a live region needs places')
  if (p.datasets?.bus_routes?.status !== 'not_known' && !p.transport?.fallback_bus_fare) e.push('bus routes need transport.fallback_bus_fare')
  if (p.status === 'live' && !p.transport) e.push('a live region needs transport (or explicit not_known handling)')
  return e
}
