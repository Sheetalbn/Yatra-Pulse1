// Plain, readable text for the screen: no middle dots, long dashes or trailing ellipses.

/** Separators → commas, long dashes → commas, trailing "…" dropped. */
export function tidy(t) {
  return String(t ?? '')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*(…|\.\.\.)\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** A place description in one short sentence: no bracketed asides; long ones cut at the first full stop. */
export function shortDesc(t, max = 170) {
  let s = tidy(String(t ?? '').replace(/\s*\([^()]*\)/g, ''))
  s = s.replace(/\s+,/g, ',').replace(/,\s*,/g, ',')
  if (s.length > max) {
    const end = s.search(/[.!?](\s|$)/)
    if (end > 40) s = s.slice(0, end + 1)
    else {
      const cut = s.slice(0, max)
      s = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[,;:\s]+$/, '')}.`
    }
  }
  if (s && !/[.!?]$/.test(s)) s += '.'
  return s
}
