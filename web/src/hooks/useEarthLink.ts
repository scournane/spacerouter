import { useEffect, useState } from 'react'
import type { Packet } from '@/types'

export const EARTH_ONE_WAY_MIN = 20

// Every event is "sent" to Earth and arrives EARTH_ONE_WAY_MIN later. A demo of the delay only.
export function useEarthLink() {
  const [packets, setPackets] = useState<Packet[]>([])
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (packets.length === 0) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [packets.length])

  const oneWay = EARTH_ONE_WAY_MIN * 60_000
  const enRoute = packets.filter(p => p.sentAt + oneWay > now)
  const nextArrivalMs = enRoute.length ? Math.min(...enRoute.map(p => p.sentAt + oneWay)) - now : null

  return {
    packets,
    enRoute: enRoute.length,
    nextArrivalMs,
    arrivesAt: (p: Packet) => p.sentAt + oneWay,
    send: (label: string, tone: Packet['tone'] = 'info') => {
      setNow(Date.now())
      setPackets(list => [...list, { label, tone, sentAt: Date.now() }])
    },
    reset: () => setPackets([]),
  }
}
