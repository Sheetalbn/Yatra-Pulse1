// The destination pop-up shown on the map after "Route here" (flag VITE_FEATURE_PLACE_POP): a card above the
// place with its name, street, kind, the route time and the weather there now. Rendered into the map marker.
import { MapPin, Moon, Sun, CloudSun, CloudRain, Cloud, Loader2 } from 'lucide-react'
import { usePlaceAddress } from '../api/address.js'
import { useWeatherNow, aqiBand } from '../api/weatherNow.js'

const AQI_TONE = { good: 'bg-emerald-500', ok: 'bg-amber-400', warn: 'bg-orange-500', bad: 'bg-rose-600' }

function WeatherIcon({ w }) {
  const p = { size: 15, 'aria-hidden': true }
  if (/rain|drizzle|thunder/i.test(w.words)) return <CloudRain {...p} />
  if (/cloud|fog/i.test(w.words)) return w.words === 'Partly cloudy' ? <CloudSun {...p} /> : <Cloud {...p} />
  return w.day ? <Sun {...p} /> : <Moon {...p} />
}

export default function PlacePop({ place, kind, summary, loading }) {
  const { text: address } = usePlaceAddress(place)
  const w = useWeatherNow(place.lat, place.lng)
  const band = aqiBand(w?.aqi)
  return (
    <div className="yp-pop" data-testid="place-pop" role="group" aria-label={`Destination: ${place.name}`}>
      <div className="yp-pop-card">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f8c42e] text-[#0a3d31]"><MapPin size={19} aria-hidden strokeWidth={2.4} /></span>
          <div className="min-w-0">
            <p className="text-[15px] font-extrabold leading-tight text-slate-900" data-testid="place-pop-name">{place.name}</p>
            {address && <p className="mt-0.5 text-[12px] leading-snug text-slate-600">{address}</p>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2 text-[12px] font-semibold">
          {kind && <span className="rounded-full bg-[#0a5c48]/10 px-2 py-0.5 text-[#0a5c48]">{kind}</span>}
          <span className="text-[#c25a00]" data-testid="place-pop-route">
            {loading ? <span className="inline-flex items-center gap-1"><Loader2 size={12} className="animate-spin" aria-hidden />Finding route</span> : summary || ''}
          </span>
        </div>
        {w && (w.temp != null || w.aqi != null) && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-slate-700" data-testid="place-pop-weather">
            {w.temp != null && <span className="inline-flex items-center gap-1"><WeatherIcon w={w} /><strong>{w.temp}°</strong>{w.words ? ` ${w.words}` : ''}</span>}
            {band && <span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${AQI_TONE[band.tone]}`} aria-hidden />US AQI {w.aqi}, {band.label}</span>}
            <span className="text-[10px] text-slate-400">Open-Meteo</span>
          </p>
        )}
      </div>
      <span className="yp-pop-tail" aria-hidden />
      <span className="yp-pop-pin" aria-hidden />
      <span className="yp-pop-pulse" aria-hidden />
    </div>
  )
}
