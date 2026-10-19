import Schema from '@deepseek-ai/schemastery'

/** Trigger reasons for generating and emitting an agent status card. */
export type StatusCardTriggerReason = 'timer' | 'long_tool' | 'step_threshold' | 'milestone' | 'manual'

/** Default system prompt used by the summarizer LLM. */
export const DEFAULT_SUMMARIZER_SYSTEM_PROMPT = `You are an out-of-band activity monitor for an AI coding agent.
Summarize what has been accomplished so far and what is currently in progress.
Respond with ONLY a raw JSON object matching this schema:
{
  "accomplished": ["point 1", "point 2"],
  "inProgress": "brief description of current work"
}
Rules:
- Output NO markdown formatting, NO backticks, and NO surrounding text.
- "accomplished": array of 1 to 4 concise past accomplishments.
- "inProgress": one concise present-tense sentence describing what is happening right now.`

/** Token usage accounting for a status card. */
export interface StatusCardTokenUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  isHeuristic?: boolean
}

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
  tokenUsage?: {
    inputTokens: number
    outputTokens: number
    totalTokens: number
    isHeuristic?: boolean
  } | undefined
}

/** Trigger threshold settings for the watchdog, step counter, and tool timers. */
export interface TriggersConfig {
  mode?: 'auto' | 'on_demand' | undefined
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
  language?: 'auto' | 'ru' | 'en' | 'zh' | undefined
  systemPrompt?: string | undefined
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
  triggers: TriggersConfig & { mode: 'auto' | 'on_demand' }
  summarizer: SummarizerConfig & {
    language: 'auto' | 'ru' | 'en' | 'zh'
    systemPrompt: string
  }
  presentation: PresentationConfig
}

/** Cordis configuration Schema for AgentStatusMonitor. */
export const AgentStatusMonitorConfigSchema = Schema.object({
  triggers: Schema.object({
    mode: Schema.union([Schema.const('auto'), Schema.const('on_demand')]).default('auto').volatile(),
    intervalMinutes: Schema.number().default(5).min(1).max(30).volatile(),
    cooldownSeconds: Schema.number().default(90).min(0).max(600).volatile(),
    stepThreshold: Schema.number().default(8).min(1).max(50).volatile(),
    longToolThresholdSeconds: Schema.number().default(90).min(1).max(600).volatile(),
  }).default({
    mode: 'auto',
    intervalMinutes: 5,
    cooldownSeconds: 90,
    stepThreshold: 8,
    longToolThresholdSeconds: 90,
  }),
  summarizer: Schema.object({
    mode: Schema.union([Schema.const('inherit'), Schema.const('custom')]).default('inherit').volatile(),
    provider: Schema.string().volatile(),
    model: Schema.string().volatile(),
    language: Schema.union([Schema.const('auto'), Schema.const('ru'), Schema.const('en'), Schema.const('zh')]).default('auto').volatile(),
    systemPrompt: Schema.string().default(DEFAULT_SUMMARIZER_SYSTEM_PROMPT).volatile(),
  }).default({
    mode: 'inherit',
    language: 'auto',
    systemPrompt: DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  }),
  presentation: Schema.object({
    showToolBadges: Schema.boolean().default(true).volatile(),
    maxTokens: Schema.number().default(300).volatile(),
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
