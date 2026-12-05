export type Step = {
  id: string
  phase: 'assess' | 'treat'
  title: string
  say: string
  question: string
  fix: string
  pass: string
  visual?: { caption: string }
}

// Labels drawn on the 3D how-to (View details in the feed).
export type VisualLabels = {
  hand_end: string
  shoulder_end: string
  wound: string
  target: string
  note_time: string
  left_arm: string
  right_arm: string
}

export type Protocol = {
  title: string
  review_status: string
  intake: { id: string; question: string; options: { label: string; stop?: boolean }[] }[]
  intake_stop: string
  steps: Step[]
  done: { say: string; after_care: string[] }
  get_help: string
  cant_tell: string
  visual?: VisualLabels
}

export type Answer = 'yes' | 'no' | 'cant_tell'

export type CheckResult = {
  check_id?: string
  step_id?: string
  answer: Answer
  reason: string
  seen?: string
  ms: number | null
  model?: string
  mode?: 'cloud' | 'local'
  point?: [number, number] | null
}

export type Health = {
  provider: string
  model: string
  problem: string | null
  mode?: 'cloud' | 'local' | 'none'
  link_up?: boolean | null
  local_ready?: boolean | null
  mars_switch?: boolean
  local_model?: string
  local_chat_model?: string
}

// POST /api/ask: a typed question, answered from the protocol only.
export type AskResult = {
  answer: string
  grounded: boolean
  error: boolean
  ms: number | null
  model?: string
  mode?: 'cloud' | 'local'
}

export type Phase = 'start' | 'intake' | 'running' | 'help' | 'stopped' | 'done'

export type VerdictKind = 'idle' | 'checking' | 'pass' | 'fix' | 'unsure' | 'help' | 'done'

export type Verdict = { kind: VerdictKind; title?: string; reason?: string }

export type RunCheck = { stepTitle: string; answer: Answer; reason: string; image: string | null; at: string }

export type Tone = 'info' | 'pass' | 'fix' | 'unsure'

// One line in the live feed: what the AI said, what the crew did, or an update sent to Earth.
export type FeedItem = { id: number; kind: 'ai' | 'crew' | 'earth'; text: string; at: number; tone: Tone; image?: string | null; point?: [number, number] | null; stepId?: string }
