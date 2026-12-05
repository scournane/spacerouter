export type Step = {
  id: string
  phase: 'assess' | 'treat'
  title: string
  say: string
  question: string
  fix: string
  pass: string
}

export type Protocol = {
  title: string
  review_status: string
  triage: { question: string; no: string }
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
}

export type Phase = 'intro' | 'triage' | 'running' | 'help' | 'stopped' | 'done'

export type VerdictKind = 'idle' | 'checking' | 'pass' | 'fix' | 'unsure' | 'help' | 'done'

export type Verdict = { kind: VerdictKind; title?: string; reason?: string }

export type RunCheck = { stepTitle: string; answer: Answer; reason: string; image: string | null; at: string }

export type Packet = { label: string; tone: 'info' | 'pass' | 'fix' | 'unsure'; sentAt: number }
