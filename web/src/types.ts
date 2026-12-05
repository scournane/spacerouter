export type Step = {
  id: string
  title: string
  say: string
  question: string
  fix: string
  pass: string
}

export type Protocol = {
  title: string
  review_status: string
  steps: Step[]
  done: { say: string; after_care: string[] }
  get_help: string
  cant_tell: string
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
}

export type Health = {
  provider: string
  model: string
  problem: string | null
  mode?: 'cloud' | 'local' | 'none'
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

export type Phase = 'idle' | 'running' | 'help' | 'done'

export type VerdictKind = 'idle' | 'checking' | 'pass' | 'fix' | 'unsure' | 'help' | 'done'

export type Verdict = { kind: VerdictKind; title?: string; reason?: string }

export type RunCheck = { stepTitle: string; answer: Answer; reason: string; image: string | null; at: string }
