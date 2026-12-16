import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
// Tells people plainly when they are offline, so failed saves are not a surprise.
export default function ConnectionBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => { const up = () => setOnline(true), down = () => setOnline(false); addEventListener('online', up); addEventListener('offline', down); return () => { removeEventListener('online', up); removeEventListener('offline', down) } }, [])
  if (online) return null
  return <div className="connection-banner" role="status"><WifiOff size={15} /> You are offline. Learnora will reconnect automatically; changes cannot be saved until you are back online.</div>
}
