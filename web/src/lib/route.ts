// Check and uplink events for the routing island in the top bar. App says when a photo leaves
// and when its answer lands; the island moves a dot along the route the server really used.
export type RouteEvent =
  | { type: 'sent'; id: string }
  | { type: 'received'; id: string; mode?: 'cloud' | 'local'; fellBack: boolean; ms: number | null }
  | { type: 'uplink' }

const listeners = new Set<(e: RouteEvent) => void>()

export function onRoute(fn: (e: RouteEvent) => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const emit = (e: RouteEvent) => listeners.forEach(fn => fn(e))

export const routeSent = (id: string) => emit({ type: 'sent', id })
export const routeReceived = (id: string, r: { mode?: 'cloud' | 'local'; fell_back?: boolean; ms: number | null }) =>
  emit({ type: 'received', id, mode: r.mode, fellBack: !!r.fell_back, ms: r.ms })
export const routeUplink = () => emit({ type: 'uplink' })
