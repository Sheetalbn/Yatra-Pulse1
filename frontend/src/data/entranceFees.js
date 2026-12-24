// Entrance fees for sights (24 Dec 2026). Restaurants, shops, stays and paid activities have no entrance fee, so
// they show none. A sight with no checked fee says "Not known" rather than a guess.
// `free: true` = no ticket to get in. `note` = what costs money once inside or to get there (boats, cameras…).
// Sources: the team's own visits (places tagged "free-entry") and public guides, named per entry.

export const ENTRANCE_UPDATED = '2026-12-24'
const TEAM = { label: 'Yatra Pulse team', url: null }

const S = {
  doorways: (path, label = 'Doorways Pondy') => ({ label, url: `https://doorwayspondy.com/${path}` }),
  makemytripParadise: { label: 'MakeMyTrip', url: 'https://makemytrip.com/tripideas/attractions/paradise-beach' },
  yappeOusteri: { label: 'Yappe', url: 'https://yappe.in/tamil-nadu/villupuram/ossudu-lake/65312' },
  indianoEden: { label: 'Indiano Travel', url: 'https://indiano.travel/?p=8189' },
  skyscannerAuroville: { label: 'Skyscanner', url: 'https://www.skyscanner.co.in/destinations/advice/sri-aurobindo-ashram-in-india' },
  trawellPichavaram: { label: 'Trawell', url: 'https://trawell.in/tamilnadu/chidambaram/pichavaram' },
  wayToIndiaMamallapuram: { label: 'WayToIndia', url: 'https://www.waytoindia.com/travel-guide/tamil-nadu/mahabalipuram' },
  asiMamallapuram: { label: 'Archaeological Survey of India', url: 'https://asi.nic.in/pages/WorldHeritageMahabalipuram' },
  revolvingPromenade: { label: 'Revolving Compass', url: 'https://revolvingcompass.com/5-best-beaches-in-pondicherry/' },
}

export const ENTRANCE = {
  // Mahabalipuram (checked 24 Dec 2026). Other Mahabalipuram spots: Not known.
  'mb-shore-temple': { free: false, adult: 40, note: 'One ASI ticket covers the Shore Temple and Pancha Rathas on the same day. ₹35 online. Foreign visitors ₹600. Free under 15.', source: S.wayToIndiaMamallapuram },
  'mb-pancha-rathas': { free: false, adult: 40, note: 'One ASI ticket covers the Shore Temple and Pancha Rathas on the same day. ₹35 online. Foreign visitors ₹600. Free under 15.', source: S.wayToIndiaMamallapuram },
  'mb-arjunas-penance': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-krishnas-butterball': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-krishna-mandapam': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-varaha-cave-temple': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-mahishasuramardini-cave': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-ramanuja-mandapam': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-dharmaraja-mandapam': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-trimurti-cave': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-kodikkal-mandapam': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-koneri-cave-temple': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  'mb-monkey-group-sculpture': { free: true, note: 'Open monument, no ticket.', source: S.wayToIndiaMamallapuram },
  // Checked against public guides
  'botanical-garden': { free: false, adult: 20, child: 10, note: 'Free under 5. Toy train and aquarium cost extra.', source: S.doorways('?p=67') },
  'ousteri-lake': { free: true, note: 'Boating costs extra.', source: S.yappeOusteri },
  'villianur-temple': { free: true, note: 'Small charge to leave footwear.', source: S.doorways('destinations/thiru-kameshwarar-temple') },
  'eden-beach': { free: true, source: S.indianoEden },
  'auroville-matrimandir': { free: true, note: 'Get the free viewing pass at the Auroville Visitors Centre. The Inner Chamber needs a free booking.', source: S.skyscannerAuroville },
  'paradise-beach': { free: true, note: 'Reached only by boat from Chunnambar Boat House; the boat costs about ₹300–₹400 return per person.', source: S.makemytripParadise },
  'pichavaram-mangroves': { free: true, note: 'You pay for the boat ride (row boats from about ₹300).', source: S.trawellPichavaram },
  'promenade-beach': { free: true, source: S.revolvingPromenade },
  'aurobindo-ashram': { free: true, source: S.skyscannerAuroville },
  // Team-marked free (tag "free-entry")
  'white-town': { free: true, source: TEAM },
  'bharathi-park': { free: true, source: TEAM },
  'sacred-heart': { free: true, source: TEAM },
  'serenity-beach': { free: true, source: TEAM },
  arikamedu: { free: true, source: TEAM },
  'manakula-vinayagar-temple': { free: true, source: TEAM },
  'cluny-embroidery': { free: true, source: TEAM },
  'notre-dame-des-anges': { free: true, source: TEAM },
  'varadaraja-perumal-temple': { free: true, source: TEAM },
  'old-lighthouse': { free: true, source: TEAM },
  'beach-sunrise-date': { free: true, source: TEAM },
}

// Kinds of place where an entrance fee is a fair question.
const SIGHTS = new Set(['heritage', 'beach', 'nature', 'spiritual', 'hidden_gem'])
const PAID_ACTIVITY = new Set(['mangrove-forest-boating', 'sea-boating', 'cycle-white-town'])

/**
 * → null (not a sight: show nothing), or { known, free, short, long, note, source }.
 * short: "Free entrance" · "Entrance ₹20" · "Entrance fee not known"
 */
export function entranceFor(place) {
  if (!place?.id) return null
  const e = ENTRANCE[place.id]
  if (!e) {
    if (!SIGHTS.has(place.category) || PAID_ACTIVITY.has(place.id)) return null
    return { known: false, free: false, short: 'Entrance fee not known', long: 'Entrance fee: Not known', note: null, source: null }
  }
  if (e.free) return { known: true, free: true, short: 'Free entrance', long: 'Entrance: Free', note: e.note || null, source: e.source }
  const kids = e.child != null ? `, ₹${e.child} for children` : ''
  return { known: true, free: false, short: `Entrance ₹${e.adult}`, long: `Entrance: ₹${e.adult} for adults${kids}`, note: e.note || null, source: e.source }
}
