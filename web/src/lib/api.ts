import type { AskResult, CheckResult, Health, Protocol } from '@/types'

export async function getProtocol(): Promise<Protocol> {
  return (await fetch('/api/protocol')).json()
}

export async function getHealth(): Promise<Health> {
  return (await fetch('/api/health')).json()
}

export async function postCheck(stepId: string, image: string, runId: string, protocolId?: string): Promise<CheckResult> {
  try {
    const res = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId, image, runId, protocolId }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || String(res.status))
    return body
  } catch (e) {
    return { answer: 'cant_tell', reason: `Connection problem: ${(e as Error).message}`, ms: null }
  }
}

export async function postAsk(stepId: string | null, question: string, runId: string, protocolId?: string): Promise<AskResult> {
  try {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId, question, runId, protocolId }),
    })
    const body = await res.json()
    if (!res.ok) throw new Error(body.error || String(res.status))
    return body
  } catch (e) {
    return { answer: `Connection problem: ${(e as Error).message}. Check the server and try again.`, grounded: false, error: true, ms: null }
  }
}

export async function setMars(on: boolean): Promise<void> {
  await fetch('/api/mars', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on }),
  }).catch(() => {})
}

// Custom injury: the AI writes steps for what the crew typed (not reviewed).
export async function postCustomProtocol(description: string): Promise<{ protocol?: Protocol; error?: string }> {
  try {
    const res = await fetch('/api/protocols', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    })
    const body = await res.json()
    if (!res.ok) return { error: body.error || `Error ${res.status}` }
    return { protocol: body }
  } catch {
    return { error: "Couldn't reach the server." }
  }
}
