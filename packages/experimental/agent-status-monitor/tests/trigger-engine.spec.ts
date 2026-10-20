import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { Session, SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import { createUserMessage, LlmAdapter, ToolCallId, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import type { ToolDispatchExecution, ToolExecution, ToolExecutionResult } from '@deepseek-ai/dsh-tools'
import * as AgentStatusMonitor from '../src/index.ts'
import {
  ActivityCollector,
  RingBuffer,
  sanitizeToolInput,
} from '../src/collector.ts'
import {
  TriggerEngine,
} from '../src/trigger-engine.ts'
import {
  formatPromptForLlm,
  generateHeuristicSummary,
  generateStatusSummary,
  getLanguageInstruction,
} from '../src/summarizer.ts'
import {
  DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  type ResolvedAgentStatusMonitorConfig,
  type StatusCardPayload,
  type TriggersConfig,
} from '../src/types.ts'

const DEFAULT_TRIGGERS: TriggersConfig = {
  intervalMinutes: 5,
  cooldownSeconds: 90,
  stepThreshold: 8,
  longToolThresholdSeconds: 90,
}

describe('RingBuffer', () => {
  it('throws on non-positive capacity', () => {
    expect(() => new RingBuffer(0)).toThrow('RingBuffer capacity must be positive')
    expect(() => new RingBuffer(-5)).toThrow('RingBuffer capacity must be positive')
  })

  it('stores and retrieves items within capacity', () => {
    const buffer = new RingBuffer<string>(3)
    expect(buffer.size).toBe(0)
    expect(buffer.toArray()).toEqual([])

    buffer.push('a')
    buffer.push('b')
    expect(buffer.size).toBe(2)
    expect(buffer.toArray()).toEqual(['a', 'b'])
  })

  it('drops oldest items FIFO when capacity is exceeded', () => {
    const buffer = new RingBuffer<number>(3)
    buffer.push(1)
    buffer.push(2)
    buffer.push(3)
    expect(buffer.toArray()).toEqual([1, 2, 3])

    buffer.push(4)
    expect(buffer.size).toBe(3)
    expect(buffer.toArray()).toEqual([2, 3, 4])

    buffer.push(5)
    expect(buffer.size).toBe(3)
    expect(buffer.toArray()).toEqual([3, 4, 5])
  })

  it('clears all items cleanly', () => {
    const buffer = new RingBuffer<number>(3)
    buffer.push(1)
    buffer.push(2)
    buffer.clear()
    expect(buffer.size).toBe(0)
    expect(buffer.toArray()).toEqual([])
  })
})

describe('ActivityCollector', () => {
  it('tracks turn and step progression', () => {
    const baseTime = 1000
    const collector = new ActivityCollector({ startTime: baseTime })

    expect(collector.turn).toBe(1)
    expect(collector.step).toBe(1)
    expect(collector.stepsCompleted).toBe(0)
    expect(collector.stepsSinceLastCard).toBe(0)

    collector.onStepStart(1, 1, baseTime + 100)
    collector.onStepEnd(1, 1, baseTime + 500)
    expect(collector.stepsCompleted).toBe(1)
    expect(collector.stepsSinceLastCard).toBe(1)

    collector.onStepStart(1, 2, baseTime + 600)
    collector.onStepEnd(1, 2, baseTime + 1000)
    expect(collector.stepsCompleted).toBe(2)
    expect(collector.stepsSinceLastCard).toBe(2)

    collector.onTurnStart(2, baseTime + 2000)
    expect(collector.turn).toBe(2)
    expect(collector.step).toBe(1)
    expect(collector.isTurnActive).toBe(true)

    collector.onTurnEnd(2, undefined, baseTime + 3000)
    expect(collector.isTurnActive).toBe(false)
    expect(collector.getSnapshot().isTurnActive).toBe(false)
  })

  it('sanitizes large tool inputs (> 256 chars) in memory and ring buffer', () => {
    const collector = new ActivityCollector()
    const longContent = 'A'.repeat(500)
    const normalPath = 'src/index.ts'

    collector.onToolStart('c1', 'write', { file_path: normalPath, content: longContent }, 1000)
    expect(collector.activeTool?.inputSummary).toBe(normalPath)

    collector.onToolResult('c1', 'write', false, 1200)
    const snapshot = collector.getSnapshot(1300)
    expect(snapshot.recentTools).toHaveLength(1)

    const storedInput = snapshot.recentTools[0]?.input as { file_path?: string; content?: string }
    expect(storedInput.file_path).toBe(normalPath)
    expect(storedInput.content?.length).toBe(256 + 3) // 256 chars + '...'
    expect(storedInput.content?.startsWith('A'.repeat(256))).toBe(true)
    expect(storedInput.content?.endsWith('...')).toBe(true)

    // Also test direct function behavior
    expect(sanitizeToolInput(undefined)).toBeUndefined()
    const sanitizedDirect = sanitizeToolInput({ note: 'B'.repeat(300) })
    expect(sanitizedDirect?.note).toBe(`${'B'.repeat(256)}...`)
  })

  it('tracks tool execution, duration, and counts', () => {
    const baseTime = 1000
    const collector = new ActivityCollector({ startTime: baseTime })

    collector.onToolStart('call-1', 'bash', { command: 'pnpm test' }, baseTime + 100)
    expect(collector.activeTool).toEqual({
      callId: 'call-1',
      toolName: 'bash',
      startTime: baseTime + 100,
      inputSummary: 'pnpm test',
    })

    collector.onToolResult('call-1', 'bash', false, baseTime + 600)
    expect(collector.activeTool).toBeUndefined()

    const metrics = collector.getMetrics()
    expect(metrics.toolsUsed).toEqual({ bash: 1 })

    const snapshot = collector.getSnapshot(baseTime + 1000)
    expect(snapshot.recentTools).toHaveLength(1)
    expect(snapshot.recentTools[0]).toMatchObject({
      callId: 'call-1',
      toolName: 'bash',
      startTime: baseTime + 100,
      endTime: baseTime + 600,
      durationMs: 500,
      isError: false,
    })
  })

  it('detects milestone on newly completed todo items', () => {
    const collector = new ActivityCollector()

    // Initial todos
    const firstUpdate = collector.onTodoUpdate([
      { content: 'Write tests', status: 'pending' },
      { content: 'Build feature', status: 'pending' },
    ])
    expect(firstUpdate.milestoneTriggered).toBe(false)
    expect(firstUpdate.completedItems).toEqual([])

    // One transitions to completed
    const secondUpdate = collector.onTodoUpdate([
      { content: 'Write tests', status: 'completed' },
      { content: 'Build feature', status: 'in_progress' },
    ])
    expect(secondUpdate.milestoneTriggered).toBe(true)
    expect(secondUpdate.completedItems).toEqual(['Write tests'])

    // No new completions
    const thirdUpdate = collector.onTodoUpdate([
      { content: 'Write tests', status: 'completed' },
      { content: 'Build feature', status: 'in_progress' },
    ])
    expect(thirdUpdate.milestoneTriggered).toBe(false)

    const metrics = collector.getMetrics()
    expect(metrics.todoProgress).toEqual({ completed: 1, total: 2 })
  })

  it('resets step burst counter on markCardEmitted', () => {
    const collector = new ActivityCollector()
    collector.onStepEnd(1, 1)
    collector.onStepEnd(1, 2)
    collector.onStepEnd(1, 3)
    expect(collector.stepsSinceLastCard).toBe(3)

    collector.markCardEmitted('step_threshold', 5000)
    expect(collector.stepsSinceLastCard).toBe(0)
    expect(collector.lastEmittedCardTime).toBe(5000)
    expect(collector.lastEmittedReason).toBe('step_threshold')
  })
})

describe('TriggerEngine & evaluateTriggerCondition', () => {
  const engine = new TriggerEngine(DEFAULT_TRIGGERS)

  it('enforces cooldown protection after previous card', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.markCardEmitted('timer', 100_000) // emitted at t=100s

    // At t=150s (50s since last card, cooldown is 90s)
    const snapshot = collector.getSnapshot(150_000)
    const result = engine.evaluate(snapshot, 150_000, { isMilestone: true })

    expect(result.shouldTrigger).toBe(false)
    expect(result.suppressedByCooldown).toBe(true)
    expect(result.details).toContain('Cooldown active')
  })

  it('allows triggers when cooldown has elapsed', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.markCardEmitted('timer', 100_000)

    // At t=200s (100s since last card, cooldown is 90s)
    const snapshot = collector.getSnapshot(200_000)
    const result = engine.evaluate(snapshot, 200_000, { isMilestone: true })

    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('milestone')
  })

  it('allows trigger bypass with ignoreCooldown option', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.markCardEmitted('timer', 100_000)

    // At t=110s, within cooldown, but ignoreCooldown=true
    const snapshot = collector.getSnapshot(110_000)
    const result = engine.evaluate(snapshot, 110_000, { isMilestone: true, ignoreCooldown: true })

    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('milestone')
  })

  it('triggers on long-running tool execution', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.onTurnStart(1, 0)
    // Tool started at t=10_000
    collector.onToolStart('call-1', 'bash', { command: 'heavy-task' }, 10_000)

    // Check at t=50_000 (40s < 90s threshold)
    let snapshot = collector.getSnapshot(50_000)
    expect(engine.evaluate(snapshot, 50_000).shouldTrigger).toBe(false)

    // Check at t=105_000 (95s >= 90s threshold)
    snapshot = collector.getSnapshot(105_000)
    const result = engine.evaluate(snapshot, 105_000)
    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('long_tool')
  })

  it('triggers on step burst threshold', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.onTurnStart(1, 0)
    for (let i = 1; i <= 7; i++) {
      collector.onStepEnd(1, i, i * 1000)
    }

    // 7 steps < 8 threshold
    let snapshot = collector.getSnapshot(8_000)
    expect(engine.evaluate(snapshot, 8_000).shouldTrigger).toBe(false)

    // 8th step reached threshold
    collector.onStepEnd(1, 8, 8_000)
    snapshot = collector.getSnapshot(8_000)
    const result = engine.evaluate(snapshot, 8_000)
    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('step_threshold')
  })

  it('triggers on watchdog timer interval', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.onTurnStart(1, 0)

    // Check at t=4 minutes (240s < 300s)
    let snapshot = collector.getSnapshot(240_000)
    expect(engine.evaluate(snapshot, 240_000).shouldTrigger).toBe(false)

    // Check at t=5 minutes (300_000 ms = 5 min threshold)
    snapshot = collector.getSnapshot(300_000)
    const result = engine.evaluate(snapshot, 300_000)
    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('timer')
  })

  it('remains dormant when turn is inactive (timer and long_tool do not fire)', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    // No onTurnStart -> isTurnActive is false
    expect(collector.isTurnActive).toBe(false)

    // 10 minutes elapsed
    let snapshot = collector.getSnapshot(600_000)
    let result = engine.evaluate(snapshot, 600_000)
    expect(result.shouldTrigger).toBe(false)

    // Even if an active tool is recorded before turn start
    collector.onToolStart('c1', 'bash', { command: 'hung-task' }, 0)
    snapshot = collector.getSnapshot(600_000)
    result = engine.evaluate(snapshot, 600_000)
    expect(result.shouldTrigger).toBe(false)

    // Start turn -> triggers now fire
    collector.onTurnStart(1, 0)
    snapshot = collector.getSnapshot(600_000)
    result = engine.evaluate(snapshot, 600_000)
    expect(result.shouldTrigger).toBe(true)
    expect(result.reason).toBe('long_tool')

    // End turn -> dormant again
    collector.onTurnEnd(1)
    snapshot = collector.getSnapshot(600_000)
    result = engine.evaluate(snapshot, 600_000)
    expect(result.shouldTrigger).toBe(false)
  })

  it('respects priority: milestone > long_tool > step_threshold > timer', () => {
    const collector = new ActivityCollector({ startTime: 0 })
    collector.onTurnStart(1, 0)
    // Satisfy step threshold (8 steps)
    for (let i = 1; i <= 8; i++) {
      collector.onStepEnd(1, i, i * 1000)
    }
    // Satisfy long tool (running since t=10s, now t=120s)
    collector.onToolStart('call-1', 'bash', { command: 'slow' }, 10_000)

    const now = 120_000
    const snapshot = collector.getSnapshot(now)

    // With milestone flag: milestone wins over long_tool and step_threshold
    const milestoneRes = engine.evaluate(snapshot, now, { isMilestone: true })
    expect(milestoneRes.reason).toBe('milestone')

    // Without milestone flag: long_tool wins over step_threshold
    const toolRes = engine.evaluate(snapshot, now)
    expect(toolRes.reason).toBe('long_tool')
  })

  it('suppresses all automatic triggers when mode is on_demand', () => {
    const onDemandEngine = new TriggerEngine({
      ...DEFAULT_TRIGGERS,
      mode: 'on_demand',
    })

    const collector = new ActivityCollector({ startTime: 0 })
    collector.onTurnStart(1, 0)

    // 1. Step burst would normally trigger (8 steps)
    for (let i = 1; i <= 8; i++) {
      collector.onStepEnd(1, i, i * 1000)
    }
    let snapshot = collector.getSnapshot(8_000)
    expect(onDemandEngine.evaluate(snapshot, 8_000).shouldTrigger).toBe(false)

    // 2. Long running tool would normally trigger (running for 100s > 90s threshold)
    collector.onToolStart('c1', 'bash', { command: 'slow-cmd' }, 10_000)
    snapshot = collector.getSnapshot(120_000)
    expect(onDemandEngine.evaluate(snapshot, 120_000).shouldTrigger).toBe(false)

    // 3. Milestone would normally trigger
    expect(onDemandEngine.evaluate(snapshot, 120_000, { isMilestone: true }).shouldTrigger).toBe(false)

    // 4. Watchdog timer would normally trigger (6 minutes elapsed > 5m threshold)
    snapshot = collector.getSnapshot(360_000)
    expect(onDemandEngine.evaluate(snapshot, 360_000).shouldTrigger).toBe(false)

    // 5. Dynamic config update to on_demand suppresses future triggers
    const dynamicEngine = new TriggerEngine({ ...DEFAULT_TRIGGERS, mode: 'auto' })
    expect(dynamicEngine.evaluate(snapshot, 360_000).shouldTrigger).toBe(true)
    dynamicEngine.updateConfig({ mode: 'on_demand' })
    expect(dynamicEngine.evaluate(snapshot, 360_000).shouldTrigger).toBe(false)
  })
})

describe('generateHeuristicSummary', () => {
  it('formats accomplished points from completed todos', () => {
    const collector = new ActivityCollector()
    collector.onTodoUpdate([
      { content: 'Set up package scaffold', status: 'completed' },
      { content: 'Implement core backend', status: 'completed' },
      { content: 'Write unit tests', status: 'in_progress' },
    ])

    const snapshot = collector.getSnapshot()
    const result = generateHeuristicSummary(snapshot, 'milestone')

    expect(result.summary.accomplished).toEqual([
      'Set up package scaffold',
      'Implement core backend',
    ])
    expect(result.summary.inProgress).toBe('Working on: Write unit tests')
  })

  it('derives accomplished points from tool history when todos are missing', () => {
    const collector = new ActivityCollector()
    collector.onToolStart('c1', 'read', { file_path: 'src/index.ts' }, 100)
    collector.onToolResult('c1', 'read', false, 200)

    collector.onToolStart('c2', 'edit', { file_path: 'src/index.ts' }, 300)
    collector.onToolResult('c2', 'edit', false, 400)

    const snapshot = collector.getSnapshot()
    const result = generateHeuristicSummary(snapshot, 'step_threshold')

    expect(result.summary.accomplished).toContain('Inspected file: src/index.ts')
    expect(result.summary.accomplished).toContain('Modified file: src/index.ts')
  })

  it('formats inProgress and activeOperation when an active tool is running', () => {
    const collector = new ActivityCollector()
    collector.onToolStart('c1', 'bash', { command: 'pnpm vitest run' }, 1000)

    const snapshot = collector.getSnapshot(2000)
    const result = generateHeuristicSummary(snapshot, 'long_tool')

    expect(result.summary.inProgress).toBe('Executing tool "bash" (pnpm vitest run)...')
    expect(result.activeOperation).toBe('bash: pnpm vitest run')
  })

  it('provides generic fallback when no activity recorded yet', () => {
    const collector = new ActivityCollector()
    const snapshot = collector.getSnapshot()
    const result = generateHeuristicSummary(snapshot, 'timer')

    expect(result.summary.accomplished).toEqual(['Started task execution'])
    expect(result.summary.inProgress).toBe('Processing next step')
    expect(result.activeOperation).toBeUndefined()
  })
})

describe('Context Isolation Invariant', () => {
  it('agent/status-card events NEVER enter session.deriveMessages()', () => {
    const session = Session.create(SessionId('test-status-monitor-isolation'))

    // Initially messages are empty
    expect(session.deriveMessages()).toEqual([])

    // Append a user message
    const userMsg = createUserMessage({
      content: [{ type: 'text', text: 'Hello, please write code.' }],
      source: { kind: 'user' },
    })
    session.append('user/message', userMsg, { surfaceOp: 'append' })

    // User message is in derived messages
    expect(session.deriveMessages()).toHaveLength(1)
    expect(session.deriveMessages()[0]?.content).toEqual([{ type: 'text', text: 'Hello, please write code.' }])

    // Append an agent status card event
    const statusPayload: StatusCardPayload = {
      cardId: 'card-1',
      turn: 1,
      step: 1,
      createdAt: Date.now(),
      elapsedSeconds: 15,
      triggerReason: 'step_threshold',
      summary: {
        accomplished: ['Scaffolded package', 'Created types'],
        inProgress: 'Running test suite',
      },
      activeOperation: 'bash: pnpm test',
      metrics: {
        stepsCompleted: 8,
        toolsUsed: { bash: 2, write: 3, read: 3 },
      },
    }

    session.append('agent/status-card', statusPayload)

    // Verify session log has both events
    expect(session.snapshotEvents().map(e => e.type)).toEqual([
      'user/message',
      'agent/status-card',
    ])

    // CRITICAL INVARIANT: status card MUST NOT be present in deriveMessages()
    const derived = session.deriveMessages()
    expect(derived).toHaveLength(1)
    expect(derived[0]?.content).toEqual([{ type: 'text', text: 'Hello, please write code.' }])

    // Verify no derived message mentions status card content or payload
    const serialized = JSON.stringify(derived)
    expect(serialized).not.toContain('card-1')
    expect(serialized).not.toContain('Scaffolded package')
    expect(serialized).not.toContain('Running test suite')
  })

  it('agent/status-card events NEVER surface in agent-loop LLM requests', async () => {
    const recordedRequests: GenerateOptions[] = []
    class RecordingAdapter extends LlmAdapter {
      override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
        recordedRequests.push(options)
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: 'Agent response' }
        yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Agent response' } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }

    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx)
      await ctx.plugin(AgentLoop, { agents: [] })
      ctx.llm.registerAdapter(['mock-provider'], new RecordingAdapter())

      const agent = await ctx.agentLoop.create(SessionId('isolation-loop-test'), {
        provider: 'mock-provider',
        model: 'mock-model',
      })

      // Append an agent status card event to the agent session before/between user requests
      const statusPayload: StatusCardPayload = {
        cardId: 'card-isolated-99',
        turn: 1,
        step: 1,
        createdAt: Date.now(),
        elapsedSeconds: 20,
        triggerReason: 'step_threshold',
        summary: {
          accomplished: ['SECRET_ISOLATED_ACCOMPLISHED'],
          inProgress: 'SECRET_ISOLATED_IN_PROGRESS',
        },
        activeOperation: 'bash: pnpm test',
        metrics: {
          stepsCompleted: 8,
          toolsUsed: { bash: 2 },
        },
      }
      agent.session.append('agent/status-card', statusPayload)

      // Send user prompt through the production agent loop
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: 'Legitimate user prompt' }],
        source: { kind: 'user' },
      }))
      await agent.whenIdle()

      expect(recordedRequests.length).toBeGreaterThan(0)
      for (const req of recordedRequests) {
        const messagesJson = JSON.stringify(req.messages)
        expect(messagesJson).not.toContain('card-isolated-99')
        expect(messagesJson).not.toContain('SECRET_ISOLATED_ACCOMPLISHED')
        expect(messagesJson).not.toContain('SECRET_ISOLATED_IN_PROGRESS')
        expect(messagesJson).not.toContain('agent/status-card')
        expect(messagesJson).toContain('Legitimate user prompt')
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

describe('generateStatusSummary with LLM streaming and fallbacks', () => {
  const testConfig: ResolvedAgentStatusMonitorConfig = {
    triggers: {
      ...DEFAULT_TRIGGERS,
      mode: 'auto',
    },
    summarizer: {
      mode: 'custom',
      provider: 'test-provider',
      model: 'test-model',
      language: 'auto',
      systemPrompt: DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
    },
    presentation: {
      showToolBadges: true,
      maxTokens: 300,
    },
  }

  const createTestSnapshot = () => {
    const collector = new ActivityCollector()
    collector.onTurnStart(1)
    collector.onToolStart('c1', 'bash', { command: 'pnpm test' }, 1000)
    collector.onToolResult('c1', 'bash', false, 1500)
    return collector.getSnapshot(2000)
  }

  it('parses valid JSON streaming response into structured summary', async () => {
    const snapshot = createTestSnapshot()
    const mockLlm = {
      stream: vi.fn(async function* () {
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            accomplished: ['Executed shell command: pnpm test', 'Scaffolded modules'],
            inProgress: 'Writing integration tests',
          }),
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(result.summary.accomplished).toEqual([
      'Executed shell command: pnpm test',
      'Scaffolded modules',
    ])
    expect(result.summary.inProgress).toBe('Writing integration tests')
  })

  it('falls back to heuristic summary when LLM returns invalid JSON', async () => {
    const snapshot = createTestSnapshot()
    const heuristic = generateHeuristicSummary(snapshot, 'step_threshold')

    const mockLlm = {
      stream: vi.fn(async function* () {
        yield {
          type: 'text-delta',
          index: 0,
          text: 'Here is what happened: everything is fine!',
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(result.summary).toEqual(heuristic.summary)
  })

  it('falls back to heuristic summary when LLM stream throws an error', async () => {
    const snapshot = createTestSnapshot()
    const heuristic = generateHeuristicSummary(snapshot, 'step_threshold')

    const mockLlm = {
      stream: vi.fn(async function* () {
        throw new Error('LLM connection reset by peer')
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(result.summary).toEqual(heuristic.summary)
  })

  it('falls back to heuristic summary on AbortController timeout', async () => {
    const snapshot = createTestSnapshot()
    const heuristic = generateHeuristicSummary(snapshot, 'step_threshold')

    const mockLlm = {
      stream: vi.fn(async function* () {
        // Simulate slow stream that exceeds the 20ms timeout
        await new Promise(resolve => setTimeout(resolve, 80))
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({ accomplished: ['Done'], inProgress: 'Working' }),
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
      timeoutMs: 20,
    })

    expect(result.summary).toEqual(heuristic.summary)
  })

  it('falls back to heuristic summary on external signal abort', async () => {
    const snapshot = createTestSnapshot()
    const heuristic = generateHeuristicSummary(snapshot, 'step_threshold')

    const ac = new AbortController()
    ac.abort()

    const mockLlm = {
      stream: vi.fn(async function* () {
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({ accomplished: ['Done'], inProgress: 'Working' }),
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
      signal: ac.signal,
    })

    expect(result.summary).toEqual(heuristic.summary)
  })

  it('captures token usage from BlockAssembler and returns tokenUsage in SummaryResult', async () => {
    const snapshot = createTestSnapshot()
    const mockLlm = {
      stream: vi.fn(async function* () {
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            accomplished: ['Task 1 completed'],
            inProgress: 'Working on Task 2',
          }),
        }
        yield {
          type: 'usage',
          usage: {
            inputTokens: 142,
            outputTokens: 58,
            totalTokens: 200,
          },
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const result = await generateStatusSummary({
      snapshot,
      config: testConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(result.summary.accomplished).toEqual(['Task 1 completed'])
    expect(result.summary.inProgress).toBe('Working on Task 2')
    expect(result.tokenUsage).toEqual({
      inputTokens: 142,
      outputTokens: 58,
      totalTokens: 200,
      isHeuristic: false,
    })
  })

  it('provides heuristic token usage with isHeuristic: true on heuristic fallback', () => {
    const collector = new ActivityCollector()
    const snapshot = collector.getSnapshot()
    const result = generateHeuristicSummary(snapshot, 'timer')

    expect(result.tokenUsage).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      isHeuristic: true,
    })
  })

  it('injects language instructions into the prompt when language is specified', async () => {
    const snapshot = createTestSnapshot()
    let capturedOptions: GenerateOptions | undefined

    const mockLlm = {
      stream: vi.fn(async function* (options: GenerateOptions) {
        capturedOptions = options
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            accomplished: ['Выполнено действие'],
            inProgress: 'Выполняется следующий шаг',
          }),
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    const ruConfig: ResolvedAgentStatusMonitorConfig = {
      ...testConfig,
      summarizer: {
        ...testConfig.summarizer,
        language: 'ru',
      },
    }

    await generateStatusSummary({
      snapshot,
      config: ruConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(capturedOptions).toBeDefined()
    const userMessageContent = capturedOptions!.messages[0]?.content[0]
    expect(userMessageContent).toMatchObject({ type: 'text' })
    if (userMessageContent?.type === 'text') {
      expect(userMessageContent.text).toContain('Respond in Russian')
    }
  })

  it('uses custom systemPrompt when provided, falling back to DEFAULT_SUMMARIZER_SYSTEM_PROMPT', async () => {
    const snapshot = createTestSnapshot()
    let capturedOptions: GenerateOptions | undefined

    const mockLlm = {
      stream: vi.fn(async function* (options: GenerateOptions) {
        capturedOptions = options
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            accomplished: ['Done'],
            inProgress: 'Doing',
          }),
        }
      }),
    }

    const mockCtx = {
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
    } as unknown as Context

    // 1. Custom prompt
    const customPromptConfig: ResolvedAgentStatusMonitorConfig = {
      ...testConfig,
      summarizer: {
        ...testConfig.summarizer,
        systemPrompt: 'Custom System Prompt For Status Summary',
      },
    }

    await generateStatusSummary({
      snapshot,
      config: customPromptConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(capturedOptions?.system).toBe('Custom System Prompt For Status Summary')

    // 2. Fallback to DEFAULT_SUMMARIZER_SYSTEM_PROMPT when systemPrompt is whitespace or empty
    const emptyPromptConfig: ResolvedAgentStatusMonitorConfig = {
      ...testConfig,
      summarizer: {
        ...testConfig.summarizer,
        systemPrompt: '   ',
      },
    }

    await generateStatusSummary({
      snapshot,
      config: emptyPromptConfig,
      reason: 'step_threshold',
      ctx: mockCtx,
    })

    expect(capturedOptions?.system).toBe(DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
  })

  it('inherits route from agentDefaultModel when agent options are absent', async () => {
    const snapshot = createTestSnapshot()
    let capturedOptions: GenerateOptions | undefined

    const mockLlm = {
      stream: vi.fn(async function* (options: GenerateOptions) {
        capturedOptions = options
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({
            accomplished: ['Processed via default model'],
            inProgress: 'Continuing execution',
          }),
        }
      }),
    }

    const mockAgentDefaultModel = {
      currentSelection: () => ({
        provider: 'omnilocal',
        model: 'gemini-3.8-flash-tiered-pooled',
      }),
    }

    const mockCtx = {
      get: (service: string) => {
        if (service === 'llm') return mockLlm
        if (service === 'agentDefaultModel') return mockAgentDefaultModel
        return undefined
      },
    } as unknown as Context

    const inheritConfig: ResolvedAgentStatusMonitorConfig = {
      ...testConfig,
      summarizer: {
        ...testConfig.summarizer,
        mode: 'inherit',
        provider: undefined,
        model: undefined,
      },
    }

    const result = await generateStatusSummary({
      snapshot,
      config: inheritConfig,
      reason: 'manual',
      ctx: mockCtx,
    })

    expect(capturedOptions).toBeDefined()
    expect(capturedOptions?.provider).toBe('omnilocal')
    expect(capturedOptions?.model).toBe('gemini-3.8-flash-tiered-pooled')
    expect(result.summary.accomplished).toEqual(['Processed via default model'])
    expect(result.tokenUsage?.isHeuristic).toBe(false)
  })
})

describe('AgentStatusMonitor plugin lifecycle & hooks', () => {
  it('registers hooks and automatically emits status card on step burst', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionStore)
    const fork = await ctx.plugin(AgentStatusMonitor, {
      triggers: {
        mode: 'auto',
        stepThreshold: 2,
        cooldownSeconds: 0,
      },
    })

    const session = ctx.sessions.create(SessionId('test-step-burst-session'))
    const mockAgent = { session } as unknown as Agent

    // Simulate tool execution start and completion
    const execInput: ToolDispatchExecution = {
      callId: ToolCallId('call-1'),
      name: 'read',
      arguments: { file_path: 'src/index.ts' },
      agent: mockAgent,
      rootCallId: ToolCallId('call-1'),
      token: 'token-1' as never,
      signal: new AbortController().signal,
    }
    const execSuccess: ToolExecutionResult = { isError: false, content: [], value: null }

    await ctx.waterfall(ctx as never, 'tools/execute', execInput, () => Promise.resolve(execSuccess))

    ctx.emit('tools/result', execInput as unknown as ToolExecution, execSuccess)

    // Simulate step 1
    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })
    session.append('step/end', { turn: 1, step: 1 })

    // Simulate step 2 (hits stepThreshold = 2)
    session.append('step/start', { turn: 1, step: 2 })
    session.append('step/end', { turn: 1, step: 2 })

    // Yield microtasks to allow async emitCard to settle
    await new Promise(resolve => setTimeout(resolve, 50))

    const events = session.snapshotEvents()
    const statusCards = events.filter(e => e.type === 'agent/status-card')
    expect(statusCards.length).toBeGreaterThanOrEqual(1)

    const card = statusCards[0]!.data
    expect(card.triggerReason).toBe('step_threshold')
    expect(card.summary.accomplished).toContain('Inspected file: src/index.ts')

    // Clean up
    await fork.dispose()
  })

  it('automatically emits status card on milestone (todo completion)', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionStore)
    const fork = await ctx.plugin(AgentStatusMonitor, {
      triggers: {
        mode: 'auto',
        stepThreshold: 20,
        cooldownSeconds: 0,
      },
    })

    const session = ctx.sessions.create(SessionId('test-milestone-session'))

    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })

    // Write initial todo
    session.append('todo/write', {
      todos: [
        { content: 'Build core plugin architecture', status: 'in_progress' },
      ],
    })

    // Complete the todo item -> milestone!
    session.append('todo/write', {
      todos: [
        { content: 'Build core plugin architecture', status: 'completed' },
      ],
    })

    // Yield microtasks
    await new Promise(resolve => setTimeout(resolve, 50))

    const events = session.snapshotEvents()
    const statusCards = events.filter(e => e.type === 'agent/status-card')
    expect(statusCards.length).toBeGreaterThanOrEqual(1)

    const card = statusCards[0]!.data
    expect(card.triggerReason).toBe('milestone')
    expect(card.summary.accomplished).toContain('Build core plugin architecture')

    await fork.dispose()
  })

  it('cleans up session tracking on session/disposed to prevent memory leaks', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionStore)
    const fork = await ctx.plugin(AgentStatusMonitor)

    const session = ctx.sessions.create(SessionId('test-dispose-leak-session'))
    session.append('turn/start', { turn: 1 })

    // Emit session/disposed
    ctx.emit('session/disposed', session)

    // Verify session disposal cleans up cleanly without errors
    await fork.dispose()
  })
})

describe('Prompt & Language Configuration helpers', () => {
  it('exports DEFAULT_SUMMARIZER_SYSTEM_PROMPT with raw JSON formatting rules', () => {
    expect(DEFAULT_SUMMARIZER_SYSTEM_PROMPT).toBeDefined()
    expect(DEFAULT_SUMMARIZER_SYSTEM_PROMPT).toContain('accomplished')
    expect(DEFAULT_SUMMARIZER_SYSTEM_PROMPT).toContain('inProgress')
    expect(DEFAULT_SUMMARIZER_SYSTEM_PROMPT).toContain('raw JSON object')
  })

  it('maps language codes to appropriate instructions', () => {
    expect(getLanguageInstruction('ru')).toBe('Respond in Russian')
    expect(getLanguageInstruction('zh')).toBe('Respond in Chinese')
    expect(getLanguageInstruction('en')).toBe('Respond in English')
    expect(getLanguageInstruction('auto')).toBeUndefined()
    expect(getLanguageInstruction(undefined)).toBeUndefined()
    expect(getLanguageInstruction('unknown')).toBeUndefined()
  })

  it('formats prompt with language instruction at the end', () => {
    const collector = new ActivityCollector()
    const snapshot = collector.getSnapshot()
    const promptRu = formatPromptForLlm(snapshot, 'step_threshold', 'ru')
    expect(promptRu).toContain('Respond in Russian')

    const promptAuto = formatPromptForLlm(snapshot, 'step_threshold', 'auto')
    expect(promptAuto).not.toContain('Respond in')
  })
})

describe('StatusCardPayload & StatusCardTriggerReason contracts', () => {
  it('accepts manual trigger reason and tokenUsage', () => {
    const manualCard: StatusCardPayload = {
      cardId: 'card-manual-1',
      turn: 1,
      step: 2,
      createdAt: Date.now(),
      elapsedSeconds: 5,
      triggerReason: 'manual',
      summary: {
        accomplished: ['Action executed'],
        inProgress: 'Awaiting input',
      },
      metrics: {
        stepsCompleted: 2,
        toolsUsed: {},
      },
      tokenUsage: {
        inputTokens: 120,
        outputTokens: 40,
        totalTokens: 160,
        isHeuristic: false,
      },
    }

    expect(manualCard.triggerReason).toBe('manual')
    expect(manualCard.tokenUsage?.totalTokens).toBe(160)
    expect(manualCard.tokenUsage?.isHeuristic).toBe(false)
  })
})
