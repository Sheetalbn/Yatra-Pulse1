// Every food-delivery app the Eat guide offers, and what we actually know about each one.
// Only Swiggy has an official way for another app to place orders (its MCP server, used in SwiggyOrder).
// For every other app, Yatra Pulse only opens the app or website; ordering and payment happen there.
// Nothing here is guessed: an area is filled in only where the app's own page (or its store listing) says it,
// and every entry names that source and the date it was checked. Unknown stays "Not known".
//
// area.kind:
//   national  operates in many Indian cities (its own store listing says so); a given restaurant may or may not be on it
//   limited   its own page says it serves ONLY these places, so anywhere else is "Not in <city>"
//   based     based in / started in these places; whether it reaches other places is not known
//   seen      its own site lists restaurants in these regions; other places not known
//   unknown   no service area published
import { appLinks } from './orderApps.js'

const CHECKED = '2026-12-25'

export const DELIVERY_APPS = [
  { id: 'swiggy', label: 'Swiggy', inApp: true, url: 'https://www.swiggy.com', area: { kind: 'national' },
    source: 'https://apps.apple.com/in/app/id989540920' },
  { id: 'zomato', label: 'Zomato', url: 'https://www.zomato.com', area: { kind: 'national' },
    source: 'https://apps.apple.com/app/id434613896' },
  { id: 'magicpin', label: 'magicpin', url: 'https://magicpin.in', area: { kind: 'national' },
    source: 'https://apps.apple.com/in/app/magicpin-food-fashion-delivery/id1171775851' },
  { id: 'eatsure', label: 'EatSure', url: 'https://www.eatsure.com', area: { kind: 'national', note: '80+ cities' },
    source: 'https://apps.apple.com/app/id808796222' },
  { id: 'cookr', label: 'Cookr', url: 'https://cookr.in', area: { kind: 'based', places: ['chennai'], note: 'Home-cooked food from local home cooks. Based in Chennai.' },
    source: 'https://www.cbinsights.com/company/cookr' },
  { id: 'zaaroz', label: 'Zaaroz', url: 'https://apps.apple.com/app/id1455638530', area: { kind: 'based', places: ['cuddalore'], note: 'Started in Cuddalore district (Chidambaram).' },
    source: 'https://apps.apple.com/app/id1455638530' },
  { id: 'getngo', label: 'GetNGo', url: 'https://getngo.app', area: { kind: 'limited', places: ['coimbatore'], note: 'Serves selected areas of Coimbatore.' },
    source: 'https://getngo.app/' },
  { id: 'fyrush', label: 'FYRush', url: 'https://www.gosoftify.com', area: { kind: 'unknown', note: "A restaurant's own delivery channel in the Gosoftify POS." },
    source: 'https://www.gosoftify.com/' },
  { id: 'pickap', label: 'Pickap', url: null, area: { kind: 'unknown', note: 'No official website or app page found.' }, source: null },
  { id: 'ratoo', label: 'Ratoo', url: 'https://www.ratooapp.com', area: { kind: 'limited', places: ['thiruppuvanam'], note: 'Serves Thiruppuvanam and 7 km around it.' },
    source: 'https://www.ratooapp.com/' },
  { id: 'vaangio', label: 'Vaangio', url: 'https://apps.apple.com/app/id6741112565', area: { kind: 'unknown', note: 'Small towns and cities in Tamil Nadu; which ones is not published.' },
    source: 'https://apps.apple.com/ml/app/vaangio/id6741112565' },
  { id: 'sevagan', label: 'Sevagan', url: 'https://play.google.com/store/apps/details?id=in.sevagan.onlinedelivery', area: { kind: 'based', places: ['pudukkottai'], note: 'Pudukkottai.' },
    source: 'https://apkpure.com/sevagan-food-order-online/in.sevagan.onlinedelivery' },
  { id: 'keeggi', label: 'Keeggi', url: 'https://keeggi.in', area: { kind: 'based', places: ['kilakarai'], note: 'Kilakarai, Ramanathapuram district.' },
    source: 'https://www.justdial.com/Pondicherry/Online-Food-Delivery-Apps/nct-12090377' },
  { id: 'boxfood', label: 'Boxfood', url: 'https://apps.apple.com/app/id6469033317', area: { kind: 'unknown' },
    source: 'https://apps.apple.com/us/app/id6469033317' },
  { id: 'flyereats', label: 'Flyer Eats', url: 'https://flyereats.in', area: { kind: 'seen', places: ['puducherry'], note: 'Its site lists restaurants in Puducherry and Tiruppur.' },
    source: 'https://flyereats.in/cuisine?category=110' },
  { id: 'togox', label: 'Togox', url: 'https://togox.in', area: { kind: 'unknown' },
    source: 'https://play.google.com/store/apps/details?id=togox.onlinedelivery.shop' },
  { id: 'eatssapp', label: 'EatssApp', url: 'https://eatssapp.com', area: { kind: 'unknown', note: 'Focuses on rural areas.' },
    source: 'https://eatssapp.com/' },
  { id: 'puraex', label: 'PuraEx', url: 'https://puradelivery.com', area: { kind: 'based', places: ['chennai'], note: 'Pura Eats app. Based in Chennai.' },
    source: 'https://play.google.com/store/apps/details?id=com.bhive.puraeats' },
  { id: 'needele', label: 'Needele', url: 'https://apps.apple.com/app/id1613888861', area: { kind: 'unknown' },
    source: 'https://apps.apple.com/id/app/needele/id1613888861' },
].map((a) => ({ ...a, checked: CHECKED }))

const PLACE = { thiruppuvanam: 'Thiruppuvanam', coimbatore: 'Coimbatore', chennai: 'Chennai', cuddalore: 'Cuddalore', pudukkottai: 'Pudukkottai', kilakarai: 'Kilakarai', puducherry: 'Puducherry' }

/**
 * One app's status for one restaurant in one region:
 *   listed    the restaurant's own page on this app is known → open that page
 *   in_area   the app works in this city; whether this restaurant is on it is not known
 *   not_here  the app's own page says it serves only other places
 *   unknown   service area not known
 *   no_link   no official page found for the app at all
 */
export function appStatus(app, { restaurantLinks = {}, regionId }) {
  if (restaurantLinks[app.id]) return { state: 'listed', url: restaurantLinks[app.id] }
  if (!app.url) return { state: 'no_link' }
  const { kind, places = [] } = app.area
  if (kind === 'national') return { state: 'in_area', url: app.url }
  if ((kind === 'limited' || kind === 'based' || kind === 'seen') && places.includes(regionId)) return { state: 'in_area', url: app.url }
  if (kind === 'limited') return { state: 'not_here', url: app.url, only: places.map((p) => PLACE[p] || p).join(', ') }
  return { state: 'unknown', url: app.url }
}

/** All apps for a restaurant, grouped for the order sheet. */
export function appsForRestaurant(r, regionId) {
  const restaurantLinks = Object.fromEntries(appLinks(r).map((a) => [a.id, a.url]))
  const all = DELIVERY_APPS.map((app) => ({ app, ...appStatus(app, { restaurantLinks, regionId }) }))
  return {
    listed: all.filter((x) => x.state === 'listed'),
    inArea: all.filter((x) => x.state === 'in_area'),
    other: all.filter((x) => x.state === 'unknown' || x.state === 'not_here' || x.state === 'no_link'),
  }
}

/** What the restaurant's own listing says about delivery: true, false or null (not known). */
export const deliveryOffered = (r) => (typeof r?.order?.service?.delivery === 'boolean' ? r.order.service.delivery : null)
