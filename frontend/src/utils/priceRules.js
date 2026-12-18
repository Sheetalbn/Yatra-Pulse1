// Fair-price rules (WEB_CONTEXT 6b). Pure functions, no UI.
// Tone rule: advice is always polite and non-accusatory.

export const VERDICTS = {
  WITHIN: 'Within Expected Range',
  SLIGHT: 'Slightly Above Range',
  SIGNIFICANT: 'Significantly Above Local Rates',
  INSUFFICIENT: 'Insufficient Data',
  TAX: 'Tax',
  OPTIONAL: 'Optional charge',
}

export const PEAK_MULTIPLIER = 1.2
export const MIN_SAMPLE_SIZE = 3
/** Below this many prices a comparison is shown as "indicative" only (plan §5.3). */
export const ESTABLISHED_SAMPLE_SIZE = 10
export const PRICE_DISCLAIMER = 'This compares prices only. It does not mean the business did anything wrong; prices vary with portion, quality and location.'

export const SERVICE_CHARGE_RE = /service\s*charge|\bS\.?\s?C\b\.?/i
export const TAX_RE = /\b(c|s|i|u)?gst\b|\btax\b|\bvat\b|\bcess\b/i

export const SERVICE_CHARGE_FLAG = 'Optional. You can ask for this to be removed.'
export const SERVICE_CHARGE_INFO =
  'CCPA guidelines (4 Jul 2022), upheld by the Delhi High Court on 28 Mar 2025, say restaurants cannot add a service charge automatically or by default. Restaurant bodies have appealed, but the High Court has refused interim relief, so the ruling stays in force (checked Dec 2026). Tipping is your choice.'
export const SERVICE_CHARGE_TIP =
  '“Could you please remove the service charge? I’d prefer to leave a tip myself.” If it isn’t removed, you can call the National Consumer Helpline on 1915.'

const round = (n) => Math.round(n)

function adviceFor(verdict, b, fairMax) {
  switch (verdict) {
    case VERDICTS.WITHIN:
      return 'This looks like a normal local price. Enjoy!'
    case VERDICTS.SLIGHT:
      return `A little above what others usually pay (up to about ₹${round(fairMax)}). You could politely ask if there is a better price, or it may simply be a premium spot.`
    case VERDICTS.SIGNIFICANT:
      if (b?.source_label === 'Product MRP')
        return `This is well above the printed MRP (₹${b.max_inr}). Shops should not charge above MRP; restaurants and hotels may charge more when serving it at your table. You can politely ask to see the printed price.`
      return `Others report paying up to about ₹${round(fairMax)} for this. Portion or quality may differ. You could kindly ask what is included, or compare with a nearby place before paying.`
    default:
      return 'We don’t have enough local price reports for this yet. If you pay, consider reporting the price to help the next traveller.'
  }
}

function insufficient(b, extra = {}) {
  return {
    verdict: VERDICTS.INSUFFICIENT,
    fair_min: b ? b.min_inr : null,
    fair_max: b ? b.max_inr : null,
    pct_over: 0,
    source_label: b?.source_label || 'Not listed',
    updated_at: b?.updated_at || null,
    data_status: b?.data_status || 'demo',
    sample_size: b?.sample_size || 0,
    median_inr: b?.median_inr ?? null,
    indicative: true,
    advice: adviceFor(VERDICTS.INSUFFICIENT),
    ...extra,
  }
}

/**
 * evaluateFairPrice(itemKey, quotedInr, { isPeakOrPremium, km, qty }, benchmarks)
 * → { verdict, fair_min, fair_max, pct_over, source_label, updated_at, sample_size, advice }
 */
export function evaluateFairPrice(itemKey, quotedInr, opts = {}, benchmarks = []) {
  const { isPeakOrPremium = false, km = null, qty = 1 } = opts
  const b = benchmarks.find((x) => x.item_key === itemKey)
  const quoted = Number(quotedInr)
  if (!b || !Number.isFinite(quoted) || quoted < 0) return insufficient(b)
  if ((b.sample_size || 0) < MIN_SAMPLE_SIZE) return insufficient(b)

  let fairMin = b.min_inr
  let fairMax = b.max_inr
  let sampleSize = b.sample_size

  if (b.unit === 'minimum') {
    // Distance fare (auto, bus, cab): minimum up to base_km, then per km
    const perKm = benchmarks.find((x) => x.item_key === (b.per_km_key || `${itemKey}_km`))
    const dist = Number.isFinite(Number(km)) && Number(km) > 0 ? Number(km) : b.base_km || 0
    const extra = Math.max(0, dist - (b.base_km || 0))
    if (perKm) {
      fairMin += extra * perKm.min_inr
      fairMax += extra * perKm.max_inr
      sampleSize = Math.min(sampleSize, perKm.sample_size)
    }
  } else {
    const q = Math.max(1, Number(qty) || 1)
    fairMin *= q
    fairMax *= q
  }

  if (isPeakOrPremium) fairMax *= PEAK_MULTIPLIER

  const pctOver = quoted > fairMax && fairMax > 0 ? ((quoted - fairMax) / fairMax) * 100 : 0
  let verdict = VERDICTS.WITHIN
  if (quoted > fairMax) verdict = pctOver <= 25 ? VERDICTS.SLIGHT : VERDICTS.SIGNIFICANT

  return {
    verdict,
    fair_min: round(fairMin),
    fair_max: round(fairMax),
    pct_over: round(pctOver),
    source_label: b.source_label,
    updated_at: b.updated_at,
    data_status: b.data_status,
    sample_size: sampleSize,
    median_inr: b.unit === 'minimum' ? null : b.median_inr != null ? round(b.median_inr * Math.max(1, Number(qty) || 1)) : null,
    indicative: sampleSize < ESTABLISHED_SAMPLE_SIZE,
    advice: adviceFor(verdict, b, fairMax),
  }
}

/** Find the best benchmark for a free-text bill line (longest alias wins). */
export function matchBenchmark(lineName, benchmarks = []) {
  const name = ` ${String(lineName || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `
  let best = null
  let bestLen = 0
  for (const b of benchmarks) {
    if (b.unit === 'per_km') continue
    const keys = [b.item_name, ...(b.aliases || [])].map((s) => s.toLowerCase())
    for (const k of keys) {
      const key = k.replace(/[^a-z0-9 ]+/g, ' ').trim()
      if (key && key.length > bestLen && name.includes(` ${key}`)) {
        best = b
        bestLen = key.length
      }
    }
  }
  return best
}

/**
 * explainBill(lines, benchmarks)
 * lines: [{ name, qty, amount_inr }]
 * → { lines: [...line, kind, verdict, ...], subtotal, total, service_charge_total, flagged_count }
 */
export function explainBill(lines = [], benchmarks = []) {
  let total = 0
  let serviceChargeTotal = 0
  let flagged = 0

  const out = lines.map((line, i) => {
    const qty = Math.max(1, Number(line.qty) || 1)
    const amount = Number(line.amount_inr) || 0
    total += amount
    const base = { ...line, qty, amount_inr: amount, idx: i }

    if (SERVICE_CHARGE_RE.test(line.name)) {
      serviceChargeTotal += amount
      flagged += 1
      return { ...base, kind: 'service_charge', verdict: VERDICTS.OPTIONAL, flag: SERVICE_CHARGE_FLAG, info: SERVICE_CHARGE_INFO, tip: SERVICE_CHARGE_TIP }
    }
    if (TAX_RE.test(line.name)) {
      return { ...base, kind: 'tax', verdict: VERDICTS.TAX, info: 'Shown as tax. We don’t judge GST rates in this version.' }
    }

    const b = matchBenchmark(line.name, benchmarks)
    if (!b) {
      return { ...base, kind: 'item', verdict: VERDICTS.INSUFFICIENT, matched: null, unit_price: amount / qty, advice: adviceFor(VERDICTS.INSUFFICIENT) }
    }
    const unitPrice = amount / qty
    const result = evaluateFairPrice(b.item_key, unitPrice, {}, benchmarks)
    if (result.verdict === VERDICTS.SLIGHT || result.verdict === VERDICTS.SIGNIFICANT) flagged += 1
    return { ...base, kind: 'item', matched: { id: b.id, item_key: b.item_key, item_name: b.item_name }, unit_price: round(unitPrice), ...result }
  })

  return {
    lines: out,
    total: Math.round(total * 100) / 100,
    service_charge_total: serviceChargeTotal,
    total_without_service_charge: Math.round((total - serviceChargeTotal) * 100) / 100,
    flagged_count: flagged,
  }
}
