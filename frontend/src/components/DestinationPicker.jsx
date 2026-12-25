// "Where's this trip?" — the first page after login (flag VITE_FEATURE_DEST_PICKER). One tile per place in the app
// (photo square + name, as in the team's sketch). Choosing one switches the whole app to that place, so Discover and
// the trip suggestions are about it. Places without surveyed data say so; nothing is borrowed from another place.
import { MapPin, ArrowRight, Check } from 'lucide-react'
import BrandMark from './BrandMark.jsx'
import { allPacks, isLive } from '../regions/registry.js'
import { regionCoverage, regionData } from '../regions/data.js'
import { setRegion, useRegion } from '../regions/current.js'
import { chooseDestination, getHomeTown } from '../state/trip.js'
import { bundledPlacePhoto } from '../data/placePhotos.js'

// A real photo of each place that has one bundled (Wikimedia Commons, credited on the place's card).
const COVER = { puducherry: 'promenade-beach', mahabalipuram: 'mb-shore-temple', madurai: 'md-meenakshi-temple', rameswaram: 'rm-ramanathaswamy-temple', kanyakumari: 'kk-vivekananda-rock-memorial', ooty: 'ot-government-botanical-garden', kodaikanal: 'kd-kodaikanal-lake' }

export default function DestinationPicker() {
  const current = useRegion()
  const packs = allPacks()
  const home = getHomeTown()
  return (
    <div className="min-h-screen bg-brand-900 px-4 py-8 font-display sm:py-12" data-testid="destination-picker">
      <div className="mx-auto w-full max-w-4xl">
        <div className="flex items-center justify-center gap-2 text-gold-100">
          <BrandMark className="h-10 w-10" />
          <span className="font-serif text-2xl text-white">Yatra Pulse</span>
        </div>
        <h1 className="mt-6 text-center font-serif text-[34px] leading-tight text-white sm:text-5xl">Where&apos;s this trip?</h1>
        <p className="mx-auto mt-2 max-w-xl text-center text-gold-100/85">
          Choose a place in Tamil Nadu and Puducherry{home ? `, starting from ${home}` : ''}. Yatra Pulse then suggests what to see there.
        </p>

        <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {packs.map((p) => {
            const live = isLive(p)
            const n = regionCoverage(p.id).places
            const coverId = COVER[p.id] || regionData(p.id).places.find((x) => x.photo?.file)?.id   // pipeline regions: their first photo
            const photo = coverId ? bundledPlacePhoto(coverId) : null
            const isCurrent = current?.id === p.id
            return (
              <li key={p.id} className="min-w-0">
                <button type="button" onClick={() => chooseDestination(p.id, setRegion)} data-testid={`dest-${p.id}`}
                  aria-label={`${p.name}${live ? `, ${n} places` : ', not surveyed yet'}`}
                  className={`group flex w-full items-center gap-4 rounded-3xl bg-white/5 p-3 text-left ring-1 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400 ${isCurrent ? 'ring-gold-400' : 'ring-white/15'}`}>
                  <span className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-linear-to-br from-brand-600 to-brand-800 ring-1 ring-white/20 sm:h-28 sm:w-28">
                    {photo ? <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                      : <span className="grid h-full w-full place-items-center text-gold-300/80"><MapPin size={30} aria-hidden /></span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-2xl leading-tight text-white">{p.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-gold-100/65">{p.district} · {p.state}</span>
                    <span className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${live ? 'bg-gold-500 text-brand-900' : 'bg-white/10 text-gold-100/80'}`}>
                      {live ? `${n} places to explore` : 'Not surveyed yet'}
                    </span>
                  </span>
                  {isCurrent ? <Check size={20} className="shrink-0 text-gold-400" aria-label="Your last choice" /> : <ArrowRight size={20} className="shrink-0 text-gold-300/70 transition group-hover:translate-x-0.5" aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="mt-6 text-center text-xs text-gold-100/55">You can change the place any time from Trip Plan or the place menu at the top.</p>
      </div>
    </div>
  )
}
