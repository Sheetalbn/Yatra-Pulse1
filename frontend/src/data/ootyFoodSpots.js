// Ooty food spots for the Eat guide (shown when the region is Ooty). These are NOT menus: each spot has what it is
// known for, where it is and a price range, from the Yatra Pulse team's list of 24 Dec 2026.
// Where a public source was checked, `checked` names it, and checked facts replace the list's where they disagreed.
// Anything nobody has given us stays null and shows "Not known". Duplicates in the team list are merged.
// Left out: "Earl's Secret Roadside Tea Stall" (no public trace; Earl's Secret is the King's Cliff restaurant).

export const OOTY_SPOTS_SOURCE = 'Yatra Pulse team list, 24 Dec 2026'
export const OOTY_SPOTS_UPDATED = '2026-12-24'

const SRC = {
  siliconindia: { label: 'Silicon India travel', url: 'https://travel.siliconindia.com/news/top-5-most-visited-restaurants-in-ooty-aid-3836.html' },
  republic: { label: 'Republic World', url: 'https://www.republicworld.com/lifestyle/food/ooty-best-places-to-dine-in-on-your-trip-to-queen-of-hill-stations' },
  outlookDishes: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/amp/story/experiences/food-and-drink/5-must-try-dishes-in-ooty-and-where-to-find-them' },
  wanderlogModdys: { label: 'Wanderlog', url: 'https://app.wanderlog.com/place/details/747268' },
  littlearth: { label: 'King\'s Cliff (Littlearth)', url: 'https://littlearth.in/restaurant/earls-secret.html' },
  districtEarls: { label: 'District', url: 'https://www.district.in/dining/ooty/earls-secret-marlimund' },
  districtRama: { label: 'District', url: 'https://www.district.in/dining/ooty/hotel-coonoor-ramachandra-elk-hill' },
  veena: { label: 'Veena World', url: 'https://www.veenaworld.com/blog/restaurants-in-ooty' },
  outlookVisited: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/explore/food-and-drink/most-visited-restaurants-in-ooty' },
}

// kind: restaurant | cafe | bakery | chocolates. list: top | budget | must_try (the team list it came from).
// price: { min, max } as written in the list; from: "starts from"; for_two: a checked source's cost for two.
export const ootyFoodSpots = [
  { id: 'ooty-coffee-house', name: 'Ooty Coffee House', kind: 'cafe', list: 'top', known_for: 'Classic filter coffee and ghee roast dosa', dish: 'ghee roast dosa',
    area: 'Commercial Road', price: { min: 100, max: 200 }, checked: [SRC.veena], checked_note: 'Known for coffee and South Indian food' },
  { id: 'impala-bakery', name: 'Impala Bakery', kind: 'bakery', list: 'top', known_for: 'Ooty varkey and fresh bakes', dish: 'varkey biscuit',
    area: 'Commercial Road', price: { min: 80, max: 200 } },
  { id: 'king-star-chocolates', name: 'King Star Chocolates', kind: 'chocolates', list: 'top', known_for: 'Handmade and dark chocolates', dish: 'dark chocolate',
    area: 'Opposite the Botanical Garden', price: { min: 150, max: 400 } },
  { id: 'moddys', name: "Moddy's Chocolates & Cafe", kind: 'chocolates', list: 'top', known_for: 'Hot chocolate, desserts and chocolate-covered strawberries', dish: 'hot chocolate',
    area: 'Garden Road', price: { min: 150, max: 300 }, checked: [SRC.outlookDishes, SRC.wanderlogModdys], checked_note: 'Address corrected to Garden Road (the list said Coonoor Road)' },
  { id: 'shinkows', name: "Shinkow's Chinese Restaurant", kind: 'restaurant', list: 'top', known_for: 'Chinese classics since 1954: noodles, fried rice and chicken dishes', dish: 'chow mein',
    area: "Commissioner's Road", address: "38/83 Commissioner's Road, Ooty", price: { min: 150, max: 300 }, from: 80,
    checked: [SRC.siliconindia, SRC.republic], checked_note: "Address: Commissioner's Road (one list said Commercial Road)" },
  { id: 'nilgiri-express', name: 'Nilgiri Express', kind: 'restaurant', list: 'top', known_for: 'Badaga-style meals', dish: 'south indian thali',
    area: 'Elk Hill', price: { min: 120, max: 250 } },
  { id: 'kaimanam', name: 'Kaimanam Restaurant', kind: 'restaurant', list: 'top', known_for: 'Bamboo biryani and Nilgiri curry', dish: 'bamboo biryani',
    area: 'Club Road', price: { min: 250, max: 450 } },
  { id: 'earls-secret', name: "Earl's Secret", kind: 'restaurant', list: 'top', known_for: 'Glasshouse dining at King\'s Cliff: English breakfast, tea, Continental, Indian and Chinese', dish: 'english breakfast',
    area: "King's Cliff, Havelock Road", for_two: 1200, checked: [SRC.littlearth, SRC.districtEarls], checked_note: 'Cost for two from District (the list said ₹200–₹400)' },
  { id: 'le-cafe-ooty', name: 'Le Cafe', kind: 'cafe', list: 'top', known_for: 'Wood-fired pizza and pasta', dish: 'wood fired pizza',
    area: "Commissioner's Road", price: { min: 250, max: 450 } },
  { id: 'blooming-garden-cafe', name: 'Blooming Garden Cafe', kind: 'cafe', list: 'top', known_for: 'Continental dishes and coffee', dish: 'cappuccino',
    area: 'Tiverton Bungalow', price: { min: 200, max: 400 } },
  { id: 'hotel-taj-ooty', name: 'Hotel Taj', kind: 'restaurant', list: 'budget', known_for: 'Biryani and South Indian meals', dish: 'chicken biryani',
    area: 'Charing Cross', address: 'Charing Cross, Ooty, Tamil Nadu 643001', from: 120 },
  { id: 'nahars-sidewalk-cafe', name: "Nahar's Sidewalk Cafe", kind: 'cafe', list: 'budget', known_for: 'Snacks, sandwiches, pizza and coffee, good for evenings', dish: 'club sandwich',
    area: 'The Ridge', address: 'The Ridge, Ooty, Tamil Nadu 643001', from: 70 },
  { id: 'pankaj-bhojanalaya', name: 'Pankaj Bhojanalaya', kind: 'restaurant', list: 'budget', known_for: 'North Indian and veg meals at fair prices', dish: 'north indian thali',
    area: 'Commercial Road', address: 'Commercial Road, Ooty, Tamil Nadu 643001', from: 180 },
  { id: 'junior-kuppanna-ooty', name: 'Junior Kuppanna', kind: 'restaurant', list: 'budget', known_for: 'Non-veg meals and biryani', dish: 'mutton biryani',
    area: 'Woodcock Road', address: 'Woodcock Road, Ooty, Tamil Nadu 643001', from: 130 },
  { id: 'iyengar-bakery-ooty', name: 'Iyengar Bakery', kind: 'bakery', list: 'must_try', known_for: 'Chicken leg puff: flaky puff pastry around a spiced chicken drumstick', dish: 'puff pastry' },
  { id: 'tea-factory-ooty', name: 'Tea Factory', kind: 'chocolates', list: 'must_try', known_for: 'Ooty homemade chocolates, smooth and creamy', dish: 'homemade chocolate' },
  { id: 'hotel-ramachandra-ooty', name: 'Hotel Coonoor Ramachandra', kind: 'restaurant', list: 'must_try', known_for: 'Wellington parotta, chicken biryani and Dindigul mutton biryani', dish: 'parotta',
    area: 'Elk Hill', address: 'Near YMCA, Ettines Road, Elk Hill, Ooty', for_two: 500, checked: [SRC.districtRama], checked_note: 'Ooty branch of Hotel Ramachandra, Coonoor' },
  { id: 'crown-bakery-ooty', name: 'Crown Bakery', kind: 'bakery', list: 'must_try', known_for: 'Classic honey cake', dish: 'honey cake' },
  { id: 'hyderabad-biryani-house-ooty', name: 'Hyderabad Biryani House', kind: 'restaurant', list: 'must_try', known_for: 'Hyderabadi dum biryani', dish: 'hyderabadi biryani',
    checked: [SRC.outlookVisited], checked_note: 'Listed among Ooty\'s most-visited restaurants' },
]

/** Price text: a checked cost for two first, then the list's range, then "from"; otherwise "Not known". */
export function spotPrice(s) {
  const r = (n) => `₹${Number(n).toLocaleString('en-IN')}`
  if (s.for_two) return `About ${r(s.for_two)} for two`
  if (s.price) return `${r(s.price.min)} – ${r(s.price.max)}${s.from ? ` · from ${r(s.from)}` : ''}`
  if (s.from) return `From ${r(s.from)}`
  return 'Price not known'
}
