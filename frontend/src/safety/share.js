// Location sharing for the Safety screen, using only supported, public methods:
// - WhatsApp "click to chat" links (https://wa.me/<number>?text=...), which open WhatsApp with the message
//   filled in. The user still presses Send in WhatsApp. A web page cannot send WhatsApp messages by itself,
//   and cannot start WhatsApp's own "Live location": the message holds a map link to one position.
// - The phone's share sheet (Web Share API) where the browser has it.
// The message always says whether the position is current or the last known one, and when it was recorded.
import { clockText } from './location.js'

export const mapLink = ({ lat, lng }) => `https://www.google.com/maps?q=${(+lat).toFixed(6)},${(+lng).toFixed(6)}`
export const osmLink = ({ lat, lng }) => `https://www.openstreetmap.org/?mlat=${(+lat).toFixed(6)}&mlon=${(+lng).toFixed(6)}#map=17/${(+lat).toFixed(6)}/${(+lng).toFixed(6)}`

/** Driving / walking directions to a point (OpenStreetMap, as the app's map uses; Google Maps as an option). */
export const directionsLinks = (to, from) => ({
  google: `https://www.google.com/maps/dir/?api=1&destination=${(+to.lat).toFixed(6)},${(+to.lng).toFixed(6)}`,
  osm: from
    ? `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${(+from.lat).toFixed(5)}%2C${(+from.lng).toFixed(5)}%3B${(+to.lat).toFixed(5)}%2C${(+to.lng).toFixed(5)}`
    : osmLink(to),
})

/**
 * The text that goes into WhatsApp / the share sheet.
 * live = a fix taken just now with internet on; otherwise it is the last known location and says so.
 */
export function locationMessage(fix, { live, name } = {}) {
  if (!fix) return null
  const acc = Number.isFinite(fix.accuracy) && fix.accuracy != null ? ` (accurate to about ${Math.round(fix.accuracy)} m)` : ''
  const when = clockText(fix.at)
  const day = new Date(fix.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const lead = live
    ? `${name ? `${name}: ` : ''}This is my location at ${when}, ${day}${acc}.`
    : `${name ? `${name}: ` : ''}This is my LAST KNOWN location, recorded at ${when}, ${day}${acc}. I may have moved since.`
  return `${lead}\n${mapLink(fix)}\nThis is one position, not a live tracker. Sent from Yatra Pulse.`
}

/** WhatsApp click-to-chat link. phone: "+919876543210" (or empty to let the user pick a chat). */
export function whatsappLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '')
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export const canShareNatively = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
