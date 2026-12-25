// Place photos bundled with the app (Wikimedia Commons, free licences, credited), so cards show a photo
// even where outside requests are blocked. "Similar scene" in a credit = same kind of place, not this one.
// Saved by the team on 24 Dec 2026 with the app's own lookup (src/api/photos.js); credits in img/places/credits.json.
import credits from './img/places/credits.json' with { type: 'json' }

const files = import.meta.glob('./img/places/*.jpg', { eager: true, query: '?url', import: 'default' })
const byId = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().replace(/\.jpg$/, ''), url]))

/** → { url, credit, link, source } | null */
export function bundledPlacePhoto(id) {
  const url = byId[id]
  const c = credits[id]
  return url && c ? { url, credit: c.credit, link: c.link, source: 'Wikimedia Commons' } : null
}
export const placePhotoCredits = () => credits
