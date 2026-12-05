import { useEffect, useState } from 'react'

// The "Call Earth" countdown. Only a timer: nothing here stands in for the AI.
export function useEarth() {
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (endsAt === null) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [endsAt])

  const msLeft = endsAt === null ? null : Math.max(0, endsAt - now)

  return {
    msLeft,
    running: endsAt !== null,
    start: (minutes: number) => {
      setNow(Date.now())
      setEndsAt(Date.now() + minutes * 60_000)
    },
    reset: () => setEndsAt(null),
    leftInWords: () => {
      if (endsAt === null) return ''
      const s = Math.ceil(Math.max(0, endsAt - Date.now()) / 1000)
      return `${Math.floor(s / 60)} minutes ${s % 60} seconds`
    },
  }
}
