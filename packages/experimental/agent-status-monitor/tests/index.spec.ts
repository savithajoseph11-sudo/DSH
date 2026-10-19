import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { Session, SessionId, SessionStore } from '@deepseek-ai/dsh-session'
import * as AgentStatusMonitor from '../src/index.ts'
import type { StatusCardPayload } from '../src/types.ts'

interface StatusCommandDefinition {
  name: string
  description: string
  handler: (inv: unknown) => Promise<{ kind: string; text: string }>
}

describe('AgentStatusMonitor - /status Slash Command & On-Demand Emission', () => {
  it('registers /status command on direct ctx.commands and executes handler', async () => {
    let registeredDefinition: StatusCommandDefinition | undefined
    const mockCommands = {
      register: vi.fn((def) => {
        registeredDefinition = def as StatusCommandDefinition
        return vi.fn()
      }),
    }

    const mockCtx = {
      commands: mockCommands,
      on: vi.fn(),
      effect: vi.fn(),
    } as unknown as Context

    AgentStatusMonitor.apply(mockCtx)

    expect(mockCommands.register).toHaveBeenCalledTimes(1)
    expect(registeredDefinition).toBeDefined()
    expect(registeredDefinition.name).toBe('status')
    expect(registeredDefinition.description).toBe('Generate agent activity status card on demand')
    expect(typeof registeredDefinition.handler).toBe('function')

    // Execute handler with CommandInvocation shape
    const session = Session.create(SessionId('test-slash-command-invocation'))
    const mockAgent = { session } as unknown as Agent

    const result = await registeredDefinition.handler({
      agent: mockAgent,
      commandId: 'cmd-1',
      rawInput: '',
      attachments: [],
      signal: new AbortController().signal,
    })

    expect(result).toEqual({
      kind: 'success',
      text: 'Status card emitted.',
    })

    // Verify card payload in session
    const events = session.snapshotEvents()
    const cardEvents = events.filter(e => e.type === 'agent/status-card')
    expect(cardEvents).toHaveLength(1)

    const payload = cardEvents[0]!.data as StatusCardPayload
    expect(payload.triggerReason).toBe('manual')
    expect(payload.turn).toBe(1)
    expect(payload.step).toBe(1)
    expect(payload.summary.accomplished).toEqual(['Started task execution'])
    expect(payload.summary.inProgress).toBe('Processing next step')
    expect(payload.metrics.stepsCompleted).toBe(0)
    expect(payload.tokenUsage).toEqual({
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      isHeuristic: true,
    })
  })

  it('handles invocation when bare agent is passed to handler', async () => {
    let registeredDefinition: StatusCommandDefinition | undefined
    const mockCommands = {
      register: vi.fn((def) => {
        registeredDefinition = def as StatusCommandDefinition
        return vi.fn()
      }),
    }

    const mockCtx = {
      commands: mockCommands,
      on: vi.fn(),
      effect: vi.fn(),
    } as unknown as Context

    AgentStatusMonitor.apply(mockCtx)

    const session = Session.create(SessionId('test-bare-agent-invocation'))
    const mockAgent = { session } as unknown as Agent

    // Pass bare agent directly
    const result = await registeredDefinition!.handler(mockAgent)
    expect(result).toEqual({
      kind: 'success',
      text: 'Status card emitted.',
    })

    const events = session.snapshotEvents()
    const cardEvents = events.filter(e => e.type === 'agent/status-card')
    expect(cardEvents).toHaveLength(1)
    expect(cardEvents[0]!.data.triggerReason).toBe('manual')
  })

  it('registers /status command via ctx.inject(["commands"]) when commands service is resolved asynchronously', async () => {
    let registeredDefinition: StatusCommandDefinition | undefined
    const mockCommands = {
      register: vi.fn((def) => {
        registeredDefinition = def as StatusCommandDefinition
        return vi.fn()
      }),
    }

    let injectCallback: ((commandCtx: unknown) => void) | undefined
    const mockInject = vi.fn((deps, cb) => {
      injectCallback = cb
    })

    const mockCtx = {
      inject: mockInject,
      on: vi.fn(),
      effect: vi.fn(),
    } as unknown as Context

    AgentStatusMonitor.apply(mockCtx)

    expect(mockInject).toHaveBeenCalledWith(['commands'], expect.any(Function))
    expect(registeredDefinition).toBeUndefined()

    // Trigger inject callback
    const commandCtx = {
      commands: mockCommands,
      effect: vi.fn(),
    }
    injectCallback!(commandCtx)

    expect(mockCommands.register).toHaveBeenCalledTimes(1)
    expect(registeredDefinition).toBeDefined()
    expect(registeredDefinition!.name).toBe('status')
  })

  it('returns skipped message when card generation is already in progress', async () => {
    let registeredDefinition: StatusCommandDefinition | undefined
    const mockCommands = {
      register: vi.fn((def) => {
        registeredDefinition = def as StatusCommandDefinition
        return vi.fn()
      }),
    }

    // Mock Context with LLM that takes a bit of time to resolve
    let resolveLlmStream: () => void
    const llmPromise = new Promise<void>((resolve) => {
      resolveLlmStream = resolve
    })

    const mockLlm = {
      stream: vi.fn(async function* () {
        await llmPromise
        yield {
          type: 'text-delta',
          index: 0,
          text: JSON.stringify({ accomplished: ['Action'], inProgress: 'Working' }),
        }
      }),
    }

    const mockCtx = {
      commands: mockCommands,
      get: (service: string) => (service === 'llm' ? mockLlm : undefined),
      on: vi.fn(),
      effect: vi.fn(),
    } as unknown as Context

    AgentStatusMonitor.apply(mockCtx, {
      summarizer: { mode: 'custom', provider: 'test', model: 'test' },
    })

    const session = Session.create(SessionId('test-concurrency-session'))
    const mockAgent = { session } as unknown as Agent

    // Start first emission (will pause on LLM promise)
    const firstCallPromise = registeredDefinition.handler({ agent: mockAgent })

    // Second emission attempted while first is generating
    const secondResult = await registeredDefinition.handler({ agent: mockAgent })
    expect(secondResult).toEqual({
      kind: 'success',
      text: 'Status card generation skipped.',
    })

    // Resolve first emission
    resolveLlmStream!()
    const firstResult = await firstCallPromise
    expect(firstResult).toEqual({
      kind: 'success',
      text: 'Status card emitted.',
    })
  })

  it('runs smoothly without commands service present', () => {
    const mockCtx = {
      on: vi.fn(),
      effect: vi.fn(),
    } as unknown as Context

    expect(() => AgentStatusMonitor.apply(mockCtx)).not.toThrow()
  })

  it('unregisters command on plugin disposal', async () => {
    const unregisterMock = vi.fn()
    const mockCommands = {
      register: vi.fn(() => unregisterMock),
    }

    let cleanupEffect: (() => void) | undefined
    const mockCtx = {
      commands: mockCommands,
      on: vi.fn(),
      effect: vi.fn((cb) => {
        cleanupEffect = cb()
      }),
    } as unknown as Context

    AgentStatusMonitor.apply(mockCtx)
    expect(mockCommands.register).toHaveBeenCalledTimes(1)
    expect(unregisterMock).not.toHaveBeenCalled()

    // Trigger cleanup
    cleanupEffect?.()
    expect(unregisterMock).toHaveBeenCalledTimes(1)
  })

  it('integrates with real Cordis Context and CommandRuntime', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionStore)
    await ctx.plugin(CommandRuntime)
    const fork = await ctx.plugin(AgentStatusMonitor)

    const session = ctx.sessions.create(SessionId('test-cordis-command-integration'))
    const agent = { session } as unknown as Agent

    // Execute slash command via CommandRuntime
    const signal = new AbortController().signal
    const result = await ctx.commands.execute(agent, '/status', [], signal)

    expect(result).toBeDefined()
    expect(result?.result).toEqual({
      kind: 'success',
      text: 'Status card emitted.',
    })

    const events = session.snapshotEvents()
    const cardEvents = events.filter(e => e.type === 'agent/status-card')
    expect(cardEvents).toHaveLength(1)
    expect(cardEvents[0]!.data.triggerReason).toBe('manual')
    expect(cardEvents[0]!.data.tokenUsage).toBeDefined()

    await fork.dispose()
  })
})
