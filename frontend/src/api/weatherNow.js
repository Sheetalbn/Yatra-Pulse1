// Weather and air quality right now at a point, for the destination pop-up. Open-Meteo (free, no key):
// https://open-meteo.com/en/docs and https://open-meteo.com/en/docs/air-quality-api
// Nothing is guessed: a failed or missing value is simply not shown.
import { useEffect, useState } from 'react'

const memo = new Map()

/** WMO weather code → short plain words (Open-Meteo's code table). */
export function weatherWords(code) {
  if (code == null) return ''
  if (code === 0) return 'Clear'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Cloudy'
  if (code === 45 || code === 48) return 'Fog'
  if (code >= 51 && code <= 57) return 'Drizzle'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Rain'
  if (code >= 71 && code <= 77) return 'Snow'
  if (code >= 95) return 'Thunderstorm'
  return ''
}

/** US AQI band, as the US EPA names them (Open-Meteo gives the US AQI). */
export function aqiBand(v) {
  if (v == null || !Number.isFinite(v)) return null
  if (v <= 50) return { label: 'Good', tone: 'good' }
  if (v <= 100) return { label: 'Moderate', tone: 'ok' }
  if (v <= 150) return { label: 'Unhealthy for some', tone: 'warn' }
  if (v <= 200) return { label: 'Unhealthy', tone: 'bad' }
  return { label: 'Very unhealthy', tone: 'bad' }
}

export async function getWeatherNow(lat, lng) {
  const k = `${lat.toFixed(2)},${lng.toFixed(2)}`
  const hit = memo.get(k)
  if (hit && Date.now() - hit.at < 15 * 60 * 1000) return hit.v
  const w = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,is_day&timezone=auto`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  const a = fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  const [wj, aj] = await Promise.all([w, a])
  const t = wj?.current?.temperature_2m
  const v = {
    temp: Number.isFinite(t) ? Math.round(t) : null,
    words: weatherWords(wj?.current?.weather_code),
    day: wj?.current?.is_day === 1,
    aqi: Number.isFinite(aj?.current?.us_aqi) ? Math.round(aj.current.us_aqi) : null,
  }
  memo.set(k, { at: Date.now(), v })
  return v
}

export function useWeatherNow(lat, lng, enabled = true) {
  const [v, setV] = useState(null)
  useEffect(() => {
    if (!enabled || !Number.isFinite(lat) || !Number.isFinite(lng) || import.meta.env?.VITE_HOSTED_PREVIEW === 'true') return undefined
    let alive = true
    setV(null)
    getWeatherNow(lat, lng).then((x) => { if (alive) setV(x) })
    return () => { alive = false }
  }, [lat, lng, enabled])
  return v
}
