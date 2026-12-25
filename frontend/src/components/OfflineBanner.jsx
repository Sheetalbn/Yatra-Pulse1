// Shown while the device is offline, or while reports are waiting to be sent (plan §8).
import { useEffect, useState } from 'react'
import { WifiOff, CloudUpload } from 'lucide-react'
import { useOutbox, pendingCount } from '../state/outbox.js'

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false)
  const [since, setSince] = useState(null)
  useEffect(() => {
    const on = () => { setOnline(true); setSince(null) }
    const off = () => { setOnline(false); setSince(new Date()) }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return [online, since]
}

export default function OfflineBanner() {
  const [online, since] = useOnline()
  const waiting = pendingCount(useOutbox())
  if (online && !waiting) return null
  const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div role="status" data-testid="offline-banner" className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 md:px-8">
      {online ? <CloudUpload size={16} className="shrink-0" aria-hidden /> : <WifiOff size={16} className="shrink-0" aria-hidden />}
      <p className="mx-auto w-full max-w-6xl">
        {online
          ? `${waiting} report${waiting === 1 ? '' : 's'} waiting to send. We'll keep trying.`
          : `You're offline${since ? ` since ${hhmm(since)}` : ''}. You're seeing saved data, which may be out of date. Reports you make are kept and sent when you're back online${waiting ? ` (${waiting} waiting)` : ''}.`}
      </p>
    </div>
  )
}
