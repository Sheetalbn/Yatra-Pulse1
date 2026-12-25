// Famous foods of each place, for the Eat page. Each dish names the public page that says it belongs to the place
// (Tamil Nadu Tourism, Incredible India, Wikipedia, the GI registry or a travel magazine), checked 25 Dec 2026.
// "why" is our own short summary of that page. veg: true / false as commonly served; null when it varies.
// match: words to look for in the place's restaurant menus, so the card can say where the dish is on a menu.
// Team-checked: no. Treat as a starting list, not a ranking.

const TNT_PANDIYA = { label: 'Tamil Nadu Tourism', url: 'https://tamilnadutourism.tn.gov.in/food/pandiya-nadu-cuisine' }
const TNT_NANJIL = { label: 'Tamil Nadu Tourism', url: 'https://tamilnadutourism.tn.gov.in/food/nanjil-cuisine' }
const TNT_RECIPES = { label: 'Tamil Nadu Tourism', url: 'https://tamilnadutourism.tn.gov.in/food/recipes' }
const TNT_YERCAUD = { label: 'Tamil Nadu Tourism', url: 'https://www.tamilnadutourism.tn.gov.in/destinations/yercaud' }
const WP = (title) => ({ label: 'Wikipedia', url: `https://en.wikipedia.org/wiki/${title}` })
const OT_RAMESWARAM = { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/experiences/food-and-drink/filter-coffee-to-fish-curry-dishes-to-try-on-your-rameswaram-tour' }

export const FAMOUS_FOODS_CHECKED = '2026-12-25'

export const FAMOUS_FOODS = {
  puducherry: [
    { name: 'Creole fish curry', veg: false, why: 'Franco-Tamil cooking, now served at a few heritage restaurants.', match: ['creole'], source: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/experiences/food-and-drink/flavours-of-pondicherry' } },
    { name: 'Crêpes', veg: true, why: 'Sweet and savoury crêpes stayed on from French times.', match: ['crepe', 'crêpe'], source: WP('Cuisine_of_Pondicherry') },
    { name: 'Croissants and French bakes', veg: true, why: 'French bakeries and cafés are part of the old town.', match: ['croissant', 'pain au', 'baguette'], source: WP('Cuisine_of_Pondicherry') },
    { name: 'Fresh seafood', veg: false, why: 'A coastal town, so fish is plentiful.', match: ['fish', 'prawn', 'crab', 'squid'], source: WP('Cuisine_of_Pondicherry') },
    { name: 'Milagu kuzhambu', veg: true, why: 'Peppery Tamil gravy that is still the base of local home cooking.', match: ['milagu', 'pepper kuzhambu'], source: { label: 'Sahapedia', url: 'https://www.sahapedia.org/pondicherrys-melange-cuisines' } },
  ],
  chennai: [
    { name: 'Chicken 65', veg: false, why: 'Created at Hotel Buhari in Chennai.', match: ['chicken 65'], source: WP('Chicken_65') },
    { name: 'Filter coffee', veg: true, why: 'Strong decoction coffee with milk, all day long.', match: ['filter coffee', 'kaapi', 'degree coffee'], source: { label: 'Incredible India', url: 'https://prod.incredibleindia.gov.in/content/incredible-india-v2/en/destinations/chennai/food-and-cuisine.html' } },
    { name: 'Idli and sambar', veg: true, why: 'The city’s classic breakfast and street food.', match: ['idli', 'idly'], source: WP('Street_food_of_Chennai') },
    { name: 'Rose milk', veg: true, why: 'Old Mylapore shops still serve family recipes.', match: ['rose milk'], source: { label: 'Lonely Planet', url: 'https://www.lonelyplanet.com/articles/what-to-eat-and-drink-chennai' } },
  ],
  mahabalipuram: [
    { name: 'Fresh seafood', veg: false, why: 'Fish, prawns, crab and lobster from the day’s catch.', match: ['prawn', 'fish', 'crab', 'lobster', 'squid', 'calamari'], source: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/destinations/india/sand-shore-sacred-stones-and-more-the-wonders-of-mamallapuram' } },
    { name: 'Vegetarian thali', veg: true, why: 'Local meals and Chettinad food near the Shore Temple.', match: ['thali', 'meals'], source: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/destinations/india/a-guide-to-mahabalipuram-sea-surfing-and-shore-temple' } },
  ],
  madurai: [
    { name: 'Jigarthanda', veg: true, why: 'Madurai’s cold milk dessert drink. The name means “cools the heart”.', match: ['jigarthanda', 'jigar thanda'], source: TNT_PANDIYA },
    { name: 'Kari dosa', veg: false, why: 'Thick dosa topped with egg and minced mutton.', match: ['kari dosa', 'kari dosai'], source: TNT_PANDIYA },
    { name: 'Mutton chukka', veg: false, why: 'Dry-roasted spicy mutton, a Madurai street favourite.', match: ['chukka'], source: TNT_PANDIYA },
    { name: 'Kola urundai', veg: false, why: 'Spiced mutton balls.', match: ['kola urundai'], source: TNT_PANDIYA },
    { name: 'Paruthi paal', veg: true, why: 'Warm, sweet cotton-seed milk served to guests.', match: ['paruthi'], source: TNT_RECIPES },
    { name: 'Bun parotta', veg: true, why: 'Soft, layered parotta, usually eaten with salna.', match: ['bun parotta'], source: TNT_PANDIYA },
  ],
  rameswaram: [
    { name: 'Fish curry', veg: false, why: 'Fresh fish in coconut, tamarind and curry leaves.', match: ['fish curry', 'meen kuzhambu', 'fish'], source: OT_RAMESWARAM },
    { name: 'Crab, cuttlefish and octopus', veg: false, why: 'Specials from a fishing town.', match: ['crab', 'cuttlefish', 'octopus', 'squid'], source: OT_RAMESWARAM },
    { name: 'Filter coffee', veg: true, why: 'With idli and dosa near the temple.', match: ['filter coffee', 'coffee'], source: OT_RAMESWARAM },
  ],
  kanyakumari: [
    { name: 'Theeyal', veg: true, why: 'Roasted-coconut stew of Nanjil Nadu.', match: ['theeyal'], source: TNT_NANJIL },
    { name: 'Nanjil fish curry', veg: false, why: 'Coconut fish curry of the southern tip.', match: ['fish curry', 'meen'], source: TNT_NANJIL },
    { name: 'Mutta avial', veg: false, why: 'Mixed vegetables steamed with egg.', match: ['avial', 'aviyal'], source: TNT_NANJIL },
    { name: 'Kinnathappam', veg: true, why: 'Soft steamed plate cake.', match: ['kinnathappam'], source: TNT_NANJIL },
    { name: 'Matti banana', veg: true, why: 'Small, sweet local banana with a GI tag since 2023.', match: ['matti'], source: WP('Kanyakumari_Matti_Banana') },
  ],
  ooty: [
    { name: 'Ooty varkey', veg: true, why: 'Crisp, flaky baked biscuit of the Nilgiris with a GI tag.', match: ['varkey', 'varki'], source: WP('Ooty_varkey') },
    { name: 'Homemade chocolate', veg: true, why: 'Ooty’s best-known gift, alongside varkey.', match: ['chocolate'], source: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/experiences/food-and-drink/5-must-try-dishes-in-ooty-and-where-to-find-them' } },
  ],
  kodaikanal: [
    { name: 'Homemade chocolate', veg: true, why: 'Sold in small shops all over town.', match: ['chocolate'], source: { label: 'Outlook Traveller', url: 'https://www.outlooktraveller.com/explore/hills/8-offbeat-things-to-do-when-you-are-in-kodaikanal' } },
    { name: 'Plums and hill fruit', veg: true, why: 'Fresh plums and pears from the hill farms.', match: ['plum', 'pear'], source: { label: 'National Herald', url: 'https://www.nationalheraldindia.com/travel/the-magic-of-kodaikanal' } },
    { name: 'Local cheese', veg: true, why: 'The town is known for its local cheese and dairy shops.', match: ['cheese'], source: { label: 'Tamil Nadu Urban Tree', url: 'https://www.tnurbantree.tn.gov.in/kodaikanal/shopping-center/' } },
  ],
  thanjavur: [
    { name: 'Ashoka halwa', veg: true, why: 'Moong dal and ghee sweet from Thiruvaiyaru.', match: ['ashoka', 'asoka'], source: WP('Ashoka_Halwa') },
    { name: 'Kumbakonam degree coffee', veg: true, why: 'Filter coffee made with fresh cow’s milk.', match: ['degree coffee', 'filter coffee', 'kumbakonam'], source: WP('Kumbakonam_Degree_Coffee') },
  ],
  coimbatore: [
    { name: 'Arisi paruppu sadam', veg: true, why: 'Rice and dal cooked together, a Kongu home dish.', match: ['arisi paruppu', 'arisiparuppu'], source: WP('Culture_of_Coimbatore') },
    { name: 'Pallipalayam chicken', veg: false, why: 'Dry Kongu chicken with coconut and red chilli, never marinated.', match: ['pallipalayam'], source: { label: 'Air Vistara magazine', url: 'https://magazine.airvistara.com/?p=2812' } },
    { name: 'Elaneer payasam', veg: true, why: 'Tender coconut dessert of Kongu cooking.', match: ['elaneer', 'tender coconut payasam'], source: TNT_RECIPES },
  ],
  yercaud: [
    { name: 'Yercaud coffee', veg: true, why: 'Grown in the Shevaroy Hills around town.', match: ['coffee'], source: TNT_YERCAUD },
    { name: 'Oranges and black pepper', veg: true, why: 'Hill produce sold fresh in town.', match: ['orange', 'pepper'], source: TNT_YERCAUD },
  ],
  courtallam: [
    { name: 'Tirunelveli halwa', veg: true, why: 'Wheat and ghee halwa. Its story starts near Courtallam.', match: ['halwa'], source: { label: 'Open magazine', url: 'https://openthemagazine.com/features/living/the-migrant-halwa' } },
    { name: 'Parotta with mutton curry', veg: false, why: 'Flaky parotta with a peppery curry.', match: ['parotta'], source: { label: 'Curly Tales', url: 'https://curlytales.com/?p=719144' } },
    { name: 'Sodhi', veg: true, why: 'Coconut-milk curry of the Tirunelveli side.', match: ['sodhi', 'sothi'], source: { label: 'Curly Tales', url: 'https://curlytales.com/things-to-do-in-tirunelveli-thatll-make-you-fall-in-love-with-this-underrated-city' } },
  ],
}

/** The place's famous foods that fit the diet filter ('all' | 'veg' | 'nonveg'). Unknown veg shows only under All. */
export function famousFoodsFor(regionId, diet = 'all') {
  const list = FAMOUS_FOODS[regionId] || []
  if (diet === 'veg') return list.filter((f) => f.veg === true)
  if (diet === 'nonveg') return list.filter((f) => f.veg === false)
  return list
}

/** Restaurants (from the given list) whose menu has the dish, and the lowest priced match. */
export function onMenus(food, restaurants = []) {
  const words = (food.match || []).map((w) => w.toLowerCase())
  let count = 0
  let best = null
  for (const r of restaurants) {
    const hits = (r.dishes || []).filter((d) => words.some((w) => d.name.toLowerCase().includes(w)))
    if (!hits.length) continue
    count++
    for (const d of hits) if (d.price != null && !d.estimate && (!best || d.price < best.price)) best = { price: d.price, dish: d.name, restaurant: r }
  }
  return { count, best }
}
