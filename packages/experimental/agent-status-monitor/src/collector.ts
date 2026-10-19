import type {
  ActiveToolOperation,
  RecordedToolCall,
  StatusCardTriggerReason,
  StatusMetrics,
  TodoItemSnapshot,
} from './types.ts'

/** Fixed-capacity circular buffer that drops oldest items when full. */
export class RingBuffer<T> {
  private readonly buffer: (T | undefined)[]
  private head = 0
  private count = 0

  constructor(public readonly capacity: number = 50) {
    if (capacity <= 0) throw new Error('RingBuffer capacity must be positive')
    this.buffer = new Array<T | undefined>(capacity)
  }

  push(item: T): void {
    this.buffer[this.head] = item
    this.head = (this.head + 1) % this.capacity
    if (this.count < this.capacity) {
      this.count++
    }
  }

  get size(): number {
    return this.count
  }

  toArray(): T[] {
    const result: T[] = []
    const start = this.count < this.capacity ? 0 : this.head
    for (let i = 0; i < this.count; i++) {
      const idx = (start + i) % this.capacity
      const item = this.buffer[idx]
      if (item !== undefined) {
        result.push(item)
      }
    }
    return result
  }

  clear(): void {
    this.buffer.fill(undefined)
    this.head = 0
    this.count = 0
  }
}

/** Maximum length for string properties in stored tool input records. */
const MAX_TOOL_INPUT_STRING_LENGTH = 256

function sanitizeValue(val: unknown, depth = 0): unknown {
  if (typeof val === 'string') {
    return val.length > MAX_TOOL_INPUT_STRING_LENGTH
      ? `${val.slice(0, MAX_TOOL_INPUT_STRING_LENGTH)}...`
      : val
  }
  if (val === null || typeof val !== 'object' || depth >= 3) {
    return val
  }
  if (Array.isArray(val)) {
    return val.slice(0, 20).map(item => sanitizeValue(item, depth + 1))
  }
  const result: Record<string, unknown> = {}
  for (const [key, prop] of Object.entries(val as Record<string, unknown>)) {
    result[key] = sanitizeValue(prop, depth + 1)
  }
  return result
}

/** Sanitizes tool inputs to avoid retaining huge strings (e.g. file dumps) in memory. */
export function sanitizeToolInput(input?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (input === undefined) return undefined
  return sanitizeValue(input, 0) as Record<string, unknown>
}

/** Summarizes tool input arguments for active operation display. */
function summarizeToolInput(input?: Record<string, unknown>): string | undefined {
  if (input === undefined) return undefined
  if (typeof input.command === 'string' && input.command.length > 0) {
    const cmd = input.command.trim().replace(/\s+/g, ' ')
    return cmd.length > 60 ? `${cmd.slice(0, 57)}...` : cmd
  }
  if (typeof input.file_path === 'string' && input.file_path.length > 0) {
    return input.file_path
  }
  if (typeof input.path === 'string' && input.path.length > 0) {
    return input.path
  }
  if (typeof input.query === 'string' && input.query.length > 0) {
    return input.query
  }
  return undefined
}

/** Complete point-in-time snapshot of collector state. */
export interface CollectorSnapshot {
  turn: number
  step: number
  isTurnActive: boolean
  turnStartTime: number
  elapsedSeconds: number
  stepsCompleted: number
  stepsSinceLastCard: number
  toolsUsed: Record<string, number>
  activeTool?: ActiveToolOperation | undefined
  recentTools: readonly RecordedToolCall[]
  todos: readonly TodoItemSnapshot[]
  lastEmittedCardTime?: number | undefined
  lastEmittedReason?: StatusCardTriggerReason | undefined
}

/** Tracks agent runtime events and metrics in a bounded ring buffer. */
export class ActivityCollector {
  public turn = 1
  public step = 1
  public isTurnActive = false
  public turnStartTime: number
  public sessionStartTime: number
  public stepsCompleted = 0
  public stepsSinceLastCard = 0
  public activeTool?: ActiveToolOperation | undefined
  public lastEmittedCardTime?: number | undefined
  public lastEmittedReason?: StatusCardTriggerReason | undefined

  private readonly toolsCount = new Map<string, number>()
  private readonly toolHistory: RingBuffer<RecordedToolCall>
  private readonly pendingToolStarts = new Map<
    string,
    { toolName: string; startTime: number; input?: Record<string, unknown> | undefined }
  >()
  private currentTodos: TodoItemSnapshot[] = []

  constructor(options?: { historyCapacity?: number; startTime?: number }) {
    const now = options?.startTime ?? Date.now()
    this.turnStartTime = now
    this.sessionStartTime = now
    this.toolHistory = new RingBuffer<RecordedToolCall>(options?.historyCapacity ?? 50)
  }

  onTurnStart(turn: number, time?: number): void {
    this.turn = turn
    this.step = 1
    this.isTurnActive = true
    this.turnStartTime = time ?? Date.now()
  }

  onTurnEnd(_turn: number, _reason?: unknown, _time?: number): void {
    this.isTurnActive = false
    this.activeTool = undefined
    this.pendingToolStarts.clear()
  }

  onStepStart(turn: number, step: number, _time?: number): void {
    this.turn = turn
    this.step = step
  }

  onStepEnd(turn: number, step: number, _time?: number): void {
    this.turn = turn
    this.step = step
    this.stepsCompleted++
    this.stepsSinceLastCard++
  }

  onToolStart(callId: string, toolName: string, input?: Record<string, unknown>, time?: number): void {
    const start = time ?? Date.now()
    const sanitized = sanitizeToolInput(input)
    this.pendingToolStarts.set(callId, { toolName, startTime: start, input: sanitized })
    const active: ActiveToolOperation = {
      callId,
      toolName,
      startTime: start,
      inputSummary: summarizeToolInput(sanitized),
    }
    this.activeTool = active
  }

  onToolResult(callId: string, toolName: string, isError: boolean, time?: number): void {
    const now = time ?? Date.now()
    const pending = this.pendingToolStarts.get(callId)
    this.pendingToolStarts.delete(callId)

    const startTime = pending?.startTime ?? (this.activeTool?.callId === callId ? this.activeTool.startTime : now)
    const durationMs = Math.max(0, now - startTime)

    if (this.activeTool?.callId === callId) {
      this.activeTool = undefined
    }

    const currentCount = this.toolsCount.get(toolName) ?? 0
    this.toolsCount.set(toolName, currentCount + 1)

    const record: RecordedToolCall = {
      callId,
      toolName,
      input: pending?.input,
      startTime,
      endTime: now,
      durationMs,
      isError,
    }
    this.toolHistory.push(record)
  }

  onTodoUpdate(todos: TodoItemSnapshot[], _time?: number): { milestoneTriggered: boolean; completedItems: string[] } {
    const prevCompleted = new Set(
      this.currentTodos
        .filter(t => t.status === 'completed')
        .map(t => t.content),
    )
    const newCompleted = todos.filter(t => t.status === 'completed' && !prevCompleted.has(t.content))
    const completedItems = newCompleted.map(t => t.content)

    this.currentTodos = todos.map(t => ({ content: t.content, status: t.status }))

    return {
      milestoneTriggered: completedItems.length > 0,
      completedItems,
    }
  }

  markCardEmitted(reason: StatusCardTriggerReason, time?: number): void {
    this.lastEmittedCardTime = time ?? Date.now()
    this.lastEmittedReason = reason
    this.stepsSinceLastCard = 0
  }

  getMetrics(): StatusMetrics {
    const toolsUsed: Record<string, number> = {}
    for (const [name, count] of this.toolsCount) {
      toolsUsed[name] = count
    }

    const metrics: StatusMetrics = {
      stepsCompleted: this.stepsCompleted,
      toolsUsed,
    }

    if (this.currentTodos.length > 0) {
      const completed = this.currentTodos.filter(t => t.status === 'completed').length
      metrics.todoProgress = {
        completed,
        total: this.currentTodos.length,
      }
    }

    return metrics
  }

  getSnapshot(now: number = Date.now()): CollectorSnapshot {
    const toolsUsed: Record<string, number> = {}
    for (const [name, count] of this.toolsCount) {
      toolsUsed[name] = count
    }

    return {
      turn: this.turn,
      step: this.step,
      isTurnActive: this.isTurnActive,
      turnStartTime: this.turnStartTime,
      elapsedSeconds: Math.max(0, Math.floor((now - this.turnStartTime) / 1000)),
      stepsCompleted: this.stepsCompleted,
      stepsSinceLastCard: this.stepsSinceLastCard,
      toolsUsed,
      activeTool: this.activeTool,
      recentTools: this.toolHistory.toArray(),
      todos: [...this.currentTodos],
      lastEmittedCardTime: this.lastEmittedCardTime,
      lastEmittedReason: this.lastEmittedReason,
    }
  }

  reset(): void {
    this.turn = 1
    this.step = 1
    this.isTurnActive = false
    const now = Date.now()
    this.turnStartTime = now
    this.sessionStartTime = now
    this.stepsCompleted = 0
    this.stepsSinceLastCard = 0
    this.activeTool = undefined
    this.lastEmittedCardTime = undefined
    this.lastEmittedReason = undefined
    this.toolsCount.clear()
    this.pendingToolStarts.clear()
    this.toolHistory.clear()
    this.currentTodos = []
  }
}
