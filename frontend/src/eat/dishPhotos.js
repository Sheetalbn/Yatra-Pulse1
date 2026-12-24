// Dish photos bundled with the app (src/data/img/dishes), so menus show pictures everywhere, offline and inside
// pages that may not load pictures from other sites. One openly licensed photo per kind of dish, from Wikimedia
// Commons (CC0, public domain, CC BY or CC BY-SA only), credited in credits.json. They show a SIMILAR dish, never
// the restaurant's own plate, and every place that shows one says so.
import credits from '../data/img/dishes/credits.json'

const files = import.meta.glob('../data/img/dishes/*.jpg', { eager: true, query: '?url', import: 'default' })
const URLS = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().replace('.jpg', ''), url]))

// Name → kind of dish. First match wins, so specific kinds come before general ones.
const KINDS = [
  ['bamboo_biryani', /bamboo biryani/], ['biryani', /biryani|biriyani|briyani/], ['pulao', /pulao|pulav|ghee rice|jeera rice/],
  ['curd_rice', /curd rice|thayir/], ['fried_rice', /(fried|freid) rice|schezwan rice/], ['noodles', /noodle|chow ?mein|hakka|bee hoon/],
  ['english_breakfast', /english breakfast|full breakfast/], ['filter_coffee', /filter coffee|kaapi|degree coffee/],
  ['hot_chocolate', /hot chocolate|hot cocoa/], ['dosa', /dosa|dosai|ghee roast/], ['idli', /idli|idly/], ['vada', /vada|vadai/],
  ['pongal', /pongal/], ['poori', /poori|puri\b/], ['uttapam', /uttapam|oothappam/], ['upma', /upma/],
  ['chilli_chicken', /chilli chicken|chicken (65|fry|lollipop|leg)|dragon chicken|chilly chicken|kaadai/],
  ['gobi', /gobi|cauliflower|manchurian|baby corn|mushroom (65|pepper|fry)|fried vegetable|corn kernels|pepper fry|\b65\b/],
  ['paneer', /paneer/], ['dal', /\bdal\b|daal|dhal|sambar|chole|rajma/], ['butter_chicken', /butter chicken|murgh makhani/],
  ['tandoori', /tandoori|wings|barbe?[cq]ue|bbq/], ['tikka', /tikka|malai/], ['kebab', /kebab|kabab|seekh/],
  ['prawn', /prawn|shrimp|lobster|crab|calamari|squid/], ['fish', /fish|seer|pomfret|mackerel|meen/],
  ['chicken_curry', /chicken (curry|masala|chettinad|sukka|gravy|kadai|korma)|chettinad|mutton|curry|kadai|korma|masala\b|gravy|hari[a-z]*li/],
  ['soup', /soup|rasam|broth/], ['salad', /salad/], ['naan', /naan|kulcha|breadstick|garlic bread/], ['parotta', /parotta|paratha|porotta|kothu/],
  ['chapati', /chapati|chapathi|roti|phulka/], ['burger', /burger/], ['pizza', /pizza/],
  ['pasta', /pasta|penne|penna|spaghetti|fettuccine|lasagn|macaroni|ravioli/], ['sandwich', /sandwich|croque|panini|toast\b/],
  ['fries', /fries|wedges|potato/], ['shawarma', /shawarma|shawarama/], ['roll', /roll\b|wrap|kathi|frankie|taco/], ['momos', /momo/],
  ['waffle', /waffle/], ['pancake', /pancake/], ['french_toast', /french toast|pain perdu/], ['crepe', /crepe|crêpe|galette/],
  ['croissant', /croissant|viennoiserie/], ['puff', /puff|cutlet|parcel/], ['omelette', /omelette|omelet|\begg/],
  ['honey_cake', /honey cake/], ['brownie', /brownie/], ['cake', /cake|pastry|gateau|sin\b|brownie/],
  ['tart', /tart|pie\b|cheesecake/], ['cookie', /cookie|biscuit|varkey/], ['gulab_jamun', /jamun|halwa|payasam|kheer|rasmalai|sweet/],
  ['ice_cream', /ice cream|sundae|gelato|kulfi|scoop/], ['chocolate', /chocolate|truffle|fudge|praline/],
  ['mojito', /mojito|mocktail|lemonade|soda|cooler/], ['shake', /shake|smoothie|frappe/], ['lassi', /lassi|buttermilk/],
  ['juice', /juice|lime|nimbu/], ['coffee', /coffee|cappuccino|latte|espresso|americano|mocha|cold brew/],
  ['tea', /\btea\b|chai/], ['steak', /steak|grill|bbq|ribs/], ['thali', /thali|meals|platter|combo/],
]
/** The kind of dish a name is, or null. By the name only: a dish we can't place gets no picture rather than a wrong one. */
export function dishKind(name = '') {
  const t = String(name).toLowerCase()
  const hit = KINDS.find(([k, re]) => URLS[k] && re.test(t))
  return hit ? hit[0] : null
}

/** → { url, kind, credit: { author, licence, licence_url, source_url, file } } or null */
export function bundledDishPhoto(name) {
  const kind = dishKind(name)
  if (!kind) return null
  return { url: URLS[kind], kind, credit: credits[kind] || null }
}

export const bundledKinds = () => Object.keys(URLS)
export const dishCredits = () => Object.entries(credits).filter(([k]) => URLS[k]).map(([kind, c]) => ({ kind, ...c }))
