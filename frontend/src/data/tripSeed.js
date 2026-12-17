// Yatra Pulse — Trip Planner sample data (Puducherry).
// Area guides (famous sights + must-try foods) and restaurants by price tier.
// Coordinates and prices are APPROXIMATE and UNVERIFIED — the team must check
// each listing (menu prices, opening hours, location) before relying on it.
// Components must NOT import this file. Only api/client.js reads it.

const UPDATED = '2026-12-15'
const unverified = (extra = {}) => ({
  data_status: 'unverified',
  source_label: 'Approximate, check the menu',
  updated_at: UPDATED,
  ...extra,
})

/* ------------------------------------------------------------------ */
/* AREA GUIDES — a stop picks the nearest area within ~3 km            */
/* ------------------------------------------------------------------ */

export const areas = [
  {
    id: 'promenade',
    name: 'Promenade & Beach Road',
    lat: 11.9335, lng: 79.8357, radius_km: 1.2,
    famous_for: ['Sunrise on Rock Beach', 'Gandhi statue', 'Old lighthouse (1836)', 'French War Memorial', 'Evening walk, road closes to cars'],
    must_try: [
      { name: 'Tender coconut', note: 'From carts along the seafront' },
      { name: 'Sundal & roasted corn', note: 'Evening beach snacks' },
      { name: 'Filter coffee', note: 'Seafront cafés open early' },
    ],
  },
  {
    id: 'white-town',
    name: 'White Town (French Quarter)',
    lat: 11.9335, lng: 79.8335, radius_km: 0.9,
    famous_for: ['Mustard-yellow French villas', 'Our Lady of Angels church', 'Bharathi Park & Aayi Mandapam', 'Pondicherry Museum', 'Bougainvillea lanes for photos'],
    must_try: [
      { name: 'Croissants & pain au chocolat', note: 'French bakeries on Rue de Bussy' },
      { name: 'Crêpes', note: 'Sweet and savoury, in the café lanes' },
      { name: 'Creole fish curry', note: 'Franco-Tamil cooking. Try it at a heritage restaurant' },
      { name: 'Wood-fired pizza', note: 'A long-time café favourite' },
    ],
  },
  {
    id: 'tamil-quarter',
    name: 'Tamil Quarter & Grand Bazaar',
    lat: 11.9365, lng: 79.8285, radius_km: 1.0,
    famous_for: ['Manakula Vinayagar temple', 'Goubert Market (flowers, spices, fish)', 'Sri Aurobindo Ashram', 'Tamil heritage houses with thinnai verandas'],
    must_try: [
      { name: 'Idli, dosa & sambar', note: 'Morning tiffin at family-run stalls' },
      { name: 'Veg South Indian meals', note: 'Banana-leaf lunch, refills included' },
      { name: 'Jigarthanda & badam milk', note: 'Cold sweet drinks near the market' },
      { name: 'Filter coffee', note: 'Small kiosks around the market' },
    ],
  },
  {
    id: 'botanical',
    name: 'Botanical Garden & Railway Station',
    lat: 11.928, lng: 79.8265, radius_km: 0.8,
    famous_for: ['Botanical Garden (laid out in 1826)', 'Shaded walking paths', 'Railway station heritage building'],
    must_try: [
      { name: 'Tea & bajji', note: 'Station-side snack stalls' },
      { name: 'Tender coconut', note: 'Outside the garden gate' },
    ],
  },
  {
    id: 'auroville',
    name: 'Auroville',
    lat: 12.006, lng: 79.81, radius_km: 3,
    famous_for: ['Matrimandir viewing point', 'Visitors Centre', 'Eco shops & handmade goods', 'Red-earth forest roads'],
    must_try: [
      { name: 'Fresh bread & pastries', note: 'Auroville bakeries' },
      { name: 'Farm-to-table thalis', note: 'Community kitchens and cafés' },
      { name: 'Local cheese & cold-pressed juice', note: 'Made in Auroville' },
    ],
  },
  {
    id: 'paradise',
    name: 'Chunnambar & Paradise Beach',
    lat: 11.882, lng: 79.818, radius_km: 2.5,
    famous_for: ['Backwater boat ride to Paradise Beach', 'Quiet golden sand', 'Mangroves along the river'],
    must_try: [
      { name: 'Fried fish & prawns', note: 'Shacks near the boat house' },
      { name: 'Tender coconut', note: 'On the beach' },
    ],
  },
  {
    id: 'serenity',
    name: 'Serenity Beach & Kottakuppam',
    lat: 11.965, lng: 79.84, radius_km: 2,
    famous_for: ['Surf schools', 'Weekend Serenity Bazaar', 'Fishing village life'],
    must_try: [
      { name: 'Seafood platter', note: 'Beach-road restaurants' },
      { name: 'Smoothie bowls', note: 'Surf cafés' },
    ],
  },
  {
    id: 'villianur',
    name: 'Villianur',
    lat: 11.918, lng: 79.762, radius_km: 3,
    famous_for: ['Thirukameeswarar temple & chariot festival', 'Terracotta craft village', 'Ousteri Lake birds nearby'],
    must_try: [
      { name: 'Temple-street tiffin', note: 'Simple veg breakfast' },
      { name: 'Paruthi paal', note: 'Sweet cotton-seed milk, a local favourite' },
    ],
  },
]

/* ------------------------------------------------------------------ */
/* RESTAURANTS — tier: local | budget | premium | luxury               */
/* price_inr = approx. spend for one person for one meal                */
/* ------------------------------------------------------------------ */

export const restaurants = [
  // Local (₹80–250)
  { id: 'r-surguru', name: 'Surguru (Mission Street)', tier: 'local', cuisine: 'South Indian veg', lat: 11.9352, lng: 79.8318, price_inr: { min: 120, max: 250 }, known_for: 'Veg meals, ghee roast dosa', veg: true, ...unverified() },
  { id: 'r-ich', name: 'Indian Coffee House (Nehru Street)', tier: 'local', cuisine: 'Coffee & tiffin', lat: 11.9348, lng: 79.8302, price_inr: { min: 70, max: 160 }, known_for: 'Filter coffee, cutlets, egg dosa', veg: false, ...unverified() },
  { id: 'r-tiffin-mission', name: 'Family tiffin stalls, Mission Street', tier: 'local', cuisine: 'Tiffin', lat: 11.936, lng: 79.8315, price_inr: { min: 60, max: 150 }, known_for: 'Idli, pongal, vada', veg: true, ...unverified() },
  { id: 'r-goubert-mess', name: 'Market messes near Goubert Market', tier: 'local', cuisine: 'Tamil home-style', lat: 11.9375, lng: 79.8288, price_inr: { min: 100, max: 220 }, known_for: 'Fish curry meals', veg: false, ...unverified() },
  { id: 'r-auroville-canteen', name: 'Auroville community kitchens', tier: 'local', cuisine: 'Thali', lat: 12.007, lng: 79.811, price_inr: { min: 120, max: 250 }, known_for: 'Farm-fresh thali', veg: true, ...unverified() },
  { id: 'r-chunnambar-shacks', name: 'Fish shacks, Chunnambar', tier: 'local', cuisine: 'Seafood', lat: 11.881, lng: 79.816, price_inr: { min: 150, max: 300 }, known_for: 'Fried fish, prawn fry', veg: false, ...unverified() },
  { id: 'r-villianur-tiffin', name: 'Temple-street tiffin, Villianur', tier: 'local', cuisine: 'Tiffin', lat: 11.9175, lng: 79.763, price_inr: { min: 60, max: 140 }, known_for: 'Idli, pongal', veg: true, ...unverified() },

  // Budget-friendly (₹200–500)
  { id: 'r-baker-street', name: 'Baker Street (Rue de Bussy)', tier: 'budget', cuisine: 'French bakery', lat: 11.9322, lng: 79.8336, price_inr: { min: 200, max: 450 }, known_for: 'Croissants, quiche, éclairs', veg: false, ...unverified() },
  { id: 'r-le-cafe', name: 'Le Café (Beach Road)', tier: 'budget', cuisine: 'Café', lat: 11.9318, lng: 79.8365, price_inr: { min: 200, max: 450 }, known_for: 'Sea-view coffee and crêpes', veg: false, ...unverified() },
  { id: 'r-xtasi', name: 'Café Xtasi', tier: 'budget', cuisine: 'Pizza', lat: 11.9346, lng: 79.8328, price_inr: { min: 300, max: 550 }, known_for: 'Wood-fired pizza', veg: false, ...unverified() },
  { id: 'r-kasha', name: 'Kasha Ki Aasha (Rue Suffren)', tier: 'budget', cuisine: 'Café', lat: 11.9325, lng: 79.8343, price_inr: { min: 300, max: 550 }, known_for: 'Rooftop café, pancakes', veg: true, ...unverified() },
  { id: 'r-auroville-bakery', name: 'Auroville Bakery', tier: 'budget', cuisine: 'Bakery', lat: 12.0045, lng: 79.8102, price_inr: { min: 150, max: 350 }, known_for: 'Breads, cakes, cheese', veg: true, ...unverified() },
  { id: 'r-serenity-cafe', name: 'Surf cafés, Serenity Beach', tier: 'budget', cuisine: 'Café', lat: 11.9655, lng: 79.8405, price_inr: { min: 250, max: 500 }, known_for: 'Smoothie bowls, wraps', veg: true, ...unverified() },

  // Premium (₹600–1,300)
  { id: 'r-villa-shanti', name: 'Villa Shanti (Suffren Street)', tier: 'premium', cuisine: 'Franco-Tamil', lat: 11.9318, lng: 79.8342, price_inr: { min: 800, max: 1400 }, known_for: 'Creole fish curry, courtyard dining', veg: false, ...unverified() },
  { id: 'r-coromandel', name: 'Coromandel Café', tier: 'premium', cuisine: 'Continental & Indian', lat: 11.9306, lng: 79.8338, price_inr: { min: 800, max: 1400 }, known_for: 'Garden setting, desserts', veg: false, ...unverified() },
  { id: 'r-bay-of-buddha', name: 'Bay of Buddha (rooftop)', tier: 'premium', cuisine: 'Pan-Asian', lat: 11.9311, lng: 79.8363, price_inr: { min: 800, max: 1500 }, known_for: 'Sea-view rooftop', veg: false, ...unverified() },
  { id: 'r-rendezvous', name: 'Rendezvous Café', tier: 'premium', cuisine: 'French & seafood', lat: 11.9328, lng: 79.8340, price_inr: { min: 600, max: 1100 }, known_for: 'Seafood, rooftop seating', veg: false, ...unverified() },
  { id: 'r-serenity-seafood', name: 'Beach-road seafood restaurants, Serenity', tier: 'premium', cuisine: 'Seafood', lat: 11.964, lng: 79.8395, price_inr: { min: 600, max: 1200 }, known_for: 'Seafood platter', veg: false, ...unverified() },

  // Luxury (₹1,500+)
  { id: 'r-le-dupleix', name: 'Le Dupleix (heritage hotel)', tier: 'luxury', cuisine: 'French', lat: 11.9338, lng: 79.8347, price_inr: { min: 1500, max: 2800 }, known_for: '18th-century mansion dining', veg: false, ...unverified() },
  { id: 'r-palais-de-mahe', name: 'Palais de Mahé (Rue de Bussy)', tier: 'luxury', cuisine: 'Creole & French', lat: 11.932, lng: 79.8352, price_inr: { min: 1500, max: 2800 }, known_for: 'Poolside Creole dinner', veg: false, ...unverified() },
  { id: 'r-carte-blanche', name: 'Carte Blanche (Hotel de l’Orient)', tier: 'luxury', cuisine: 'Franco-Tamil', lat: 11.9301, lng: 79.8343, price_inr: { min: 1500, max: 2600 }, known_for: 'Heritage courtyard, Creole menu', veg: false, ...unverified() },
  { id: 'r-maison-perumal', name: 'Maison Perumal (Tamil Quarter)', tier: 'luxury', cuisine: 'Tamil heritage', lat: 11.9372, lng: 79.8305, price_inr: { min: 1500, max: 2600 }, known_for: 'Chettinad & Tamil home cooking', veg: false, ...unverified() },
]

/* ------------------------------------------------------------------ */
/* TOWN BUSES — corridors from Puducherry Bus Stand                     */
/* Route numbers, first/last bus and trips per day are from the PRTC     */
/* town timetable published online (tickettogetlost.com) and the         */
/* OpenStreetMap route list. They can be out of date → 'unverified'.     */
/* Stop coordinates are APPROXIMATE.                                     */
/* ------------------------------------------------------------------ */

const BUS_SRC = 'PRTC timetable published online, check at the stand'
const HUB = { id: 'bus-stand', name: 'Puducherry Bus Stand', lat: 11.9335, lng: 79.8135 }

export const busRoutes = [
  {
    id: 'villianur', routes: ['5A', '12A', '16B', '30A', '37A'], towards: 'Villianur',
    first: '04:30', last: '21:40', trips_per_day: 28,
    stops: [HUB, { id: 'villianur', name: 'Villianur (temple)', lat: 11.9172, lng: 79.7628 }],
    ...unverified({ source_label: BUS_SRC }),
  },
  {
    id: 'railway', routes: ['29A', '29B'], towards: 'Railway Station',
    first: '04:00', last: '22:00', trips_per_day: 20,
    stops: [HUB, { id: 'railway', name: 'Railway Station (Botanical Garden)', lat: 11.927, lng: 79.8265 }],
    ...unverified({ source_label: BUS_SRC }),
  },
  {
    id: 'cuddalore-road', routes: ['22A', '22B', '27A', '27B', '41A', '2A', '35A'], towards: 'Veerampattinam (Cuddalore Road)',
    first: '05:20', last: '20:40', trips_per_day: 45,
    note: 'Runs down Cuddalore Road via Ariyankuppam. Tell the conductor your stop.',
    stops: [
      HUB,
      { id: 'ariyankuppam', name: 'Ariyankuppam (for Arikamedu)', lat: 11.8995, lng: 79.8165 },
      { id: 'chunnambar', name: 'Chunnambar Boat House', lat: 11.8835, lng: 79.8165, egress_note: 'Boat across the backwater to Paradise Beach (ticket ₹200–300 return, separate)' },
    ],
    ...unverified({ source_label: BUS_SRC }),
  },
  {
    id: 'auroville-west', routes: ['10EA', '10EB'], towards: 'Aalankuppam via JIPMER & Auroville',
    first: null, last: null, trips_per_day: null,
    note: 'Timetable not published. Ask at the bus stand.',
    stops: [
      HUB,
      { id: 'jipmer', name: 'JIPMER Hospital', lat: 11.9545, lng: 79.7985 },
      { id: 'auroville', name: 'Auroville', lat: 12.006, lng: 79.8105 },
    ],
    ...unverified({ source_label: 'OpenStreetMap route list, no timetable' }),
  },
  {
    id: 'ecr', routes: [], towards: 'Kalapet / Marakkanam on East Coast Road',
    label: 'ECR buses', first: '05:30', last: '21:30', every_min: 15,
    note: 'Many private and PRTC buses use ECR. Numbers vary; check the board on the front.',
    stops: [
      HUB,
      { id: 'kottakuppam', name: 'Kottakuppam (for Serenity Beach)', lat: 11.972, lng: 79.838 },
      { id: 'auroville-ecr', name: 'Auroville junction (ECR)', lat: 11.995, lng: 79.83 },
    ],
    ...unverified({ source_label: 'Team estimate of frequency, not a published timetable' }),
  },
]
