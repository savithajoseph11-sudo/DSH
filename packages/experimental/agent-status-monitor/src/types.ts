import Schema from '@deepseek-ai/schemastery'

/** Trigger reasons for generating and emitting an agent status card. */
export type StatusCardTriggerReason = 'timer' | 'long_tool' | 'step_threshold' | 'milestone'

/** Summary points representing what was accomplished and what is currently in progress. */
export interface StatusSummary {
  accomplished: string[]
  inProgress: string
}

/** Quantitative progress and tool metrics attached to a status card. */
export interface StatusMetrics {
  stepsCompleted: number
  toolsUsed: Record<string, number>
  todoProgress?: {
    completed: number
    total: number
  } | undefined
}

/** Complete payload stored in the session log under event type `agent/status-card`. */
export interface StatusCardPayload {
  cardId: string
  turn: number
  step: number
  createdAt: number
  elapsedSeconds: number
  triggerReason: StatusCardTriggerReason
  summary: StatusSummary
  activeOperation?: string | undefined
  metrics: StatusMetrics
}

/** Trigger threshold settings for the watchdog, step counter, and tool timers. */
export interface TriggersConfig {
  intervalMinutes: number
  cooldownSeconds: number
  stepThreshold: number
  longToolThresholdSeconds: number
}

/** LLM summarizer configuration. */
export interface SummarizerConfig {
  mode: 'inherit' | 'custom'
  provider?: string | undefined
  model?: string | undefined
}

/** UI presentation options for the status card. */
export interface PresentationConfig {
  showToolBadges: boolean
  maxTokens: number
}

/** Input configuration shape accepted by the plugin. */
export interface AgentStatusMonitorConfig {
  triggers?: Partial<TriggersConfig> | undefined
  summarizer?: Partial<SummarizerConfig> | undefined
  presentation?: Partial<PresentationConfig> | undefined
}

/** Fully resolved configuration shape with defaults applied. */
export interface ResolvedAgentStatusMonitorConfig {
  triggers: TriggersConfig
  summarizer: SummarizerConfig
  presentation: PresentationConfig
}

/** Cordis configuration Schema for AgentStatusMonitor. */
export const AgentStatusMonitorConfigSchema = Schema.object({
  triggers: Schema.object({
    intervalMinutes: Schema.number().default(5).min(1).max(30),
    cooldownSeconds: Schema.number().default(90).min(0).max(600),
    stepThreshold: Schema.number().default(8).min(1).max(50),
    longToolThresholdSeconds: Schema.number().default(90).min(1).max(600),
  }).default({
    intervalMinutes: 5,
    cooldownSeconds: 90,
    stepThreshold: 8,
    longToolThresholdSeconds: 90,
  }),
  summarizer: Schema.object({
    mode: Schema.union([Schema.const('inherit'), Schema.const('custom')]).default('inherit'),
    provider: Schema.string(),
    model: Schema.string(),
  }).default({
    mode: 'inherit',
  }),
  presentation: Schema.object({
    showToolBadges: Schema.boolean().default(true),
    maxTokens: Schema.number().default(300),
  }).default({
    showToolBadges: true,
    maxTokens: 300,
  }),
})

/** Historical record of an executed tool call. */
export interface RecordedToolCall {
  callId: string
  toolName: string
  input?: Record<string, unknown> | undefined
  startTime: number
  endTime?: number | undefined
  durationMs?: number | undefined
  isError?: boolean | undefined
}

/** In-flight tool currently executing. */
export interface ActiveToolOperation {
  callId: string
  toolName: string
  startTime: number
  inputSummary?: string | undefined
}

/** Snapshot of a todo item. */
export interface TodoItemSnapshot {
  content: string
  status: 'pending' | 'in_progress' | 'completed'
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** Out-of-band agent activity status card event. */
    'agent/status-card': StatusCardPayload
    /** Todo task updates. */
    'todo/write': { todos: TodoItemSnapshot[] }
  }
}

declare module '@deepseek-ai/dsh-session' {
  interface SessionEventMap {
    /** Out-of-band agent activity status card event. */
    'agent/status-card': StatusCardPayload
    /** Todo task updates. */
    'todo/write': { todos: TodoItemSnapshot[] }
  }
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'agent-status-monitor': { kind: 'agent-status-monitor' }
  }
}
