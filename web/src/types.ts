import type { ColorSpec } from '@/lib/track'

export type Step = {
  id: string
  phase: 'assess' | 'treat'
  title: string
  say: string
  question: string
  fix: string
  pass: string
  visual?: { caption: string }
  show?: string // what the camera needs to see for this step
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
  id?: string // set on AI-written (custom) protocols
  custom?: boolean // AI-written, not reviewed
  description?: string // what the crew typed
  title: string
  review_status: string
  // colors: what the live tracker looks for (see lib/track.ts). hand: null turns the glove marks off.
  setup: { colors: { wound: ColorSpec; hand?: ColorSpec | null } }
  intake: { id: string; question: string; options: { label: string; stop?: boolean }[] }[]
  intake_stop: string
  steps: Step[]
  done: { say: string; after_care: string[] }
  // Lines about the Earth link: intake goes into the chat when the steps start, report is spoken at the hand-off.
  earth: { intake: string; report: string }
  get_help: string
  cant_tell: string
  // Words drawn over the camera. timer_step: the step whose pass starts the tourniquet timer.
  overlay: { timer_step: string; timer: string; applied_at: string; wound: string; hand: string; frame_hint: string }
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
  fell_back?: boolean
  point?: [number, number] | null
  box?: [number, number, number, number] | null
}

export type Health = {
  provider: string
  model: string
  problem: string | null
  mode?: 'cloud' | 'local' | 'none'
  link_up?: boolean | null
  ping_status?: number | null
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

// Where the AI looked, as fractions of the uploaded frame: a point and, if known, a box [x1, y1, x2, y2] around it.
export type Spot = { point?: [number, number] | null; box?: [number, number, number, number] | null }

export type Verdict = { kind: VerdictKind; title?: string; reason?: string } & Spot

export type RunCheck = { stepTitle: string; answer: Answer; reason: string; image: string | null; at: string }

export type Tone = 'info' | 'pass' | 'fix' | 'unsure'

// One line in the live feed: what the AI said, what the crew did, or an update sent to Earth.
// Earth updates add a title line, an optional verdict label and small metadata; text is the one-sentence detail.
export type FeedItem = {
  id: number
  kind: 'ai' | 'crew' | 'earth'
  text: string
  at: number
  tone: Tone
  image?: string | null
  title?: string
  verdict?: string
  meta?: string
  // Coach lines tied to a protocol step get View details (a 3D how-to of that step).
  stepId?: string
} & Spot
