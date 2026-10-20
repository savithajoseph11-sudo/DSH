import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-commands'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-tool-todo'
import type {} from '@deepseek-ai/dsh-tools'
import { ActivityCollector, type CollectorSnapshot } from './collector.ts'
import { generateStatusSummary } from './summarizer.ts'
import { TriggerEngine } from './trigger-engine.ts'
import {
  type AgentStatusMonitorConfig,
  AgentStatusMonitorConfigSchema,
  DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  type ResolvedAgentStatusMonitorConfig,
  type StatusCardPayload,
  type StatusCardTriggerReason,
  type TodoItemSnapshot,
} from './types.ts'

export * from './collector.ts'
export * from './summarizer.ts'
export * from './trigger-engine.ts'
export * from './types.ts'

export const name = 'agent-status-monitor'
export const Config = AgentStatusMonitorConfigSchema
export const inject: string[] = []

/** Unwraps potentially volatile or plain config values. */
function unwrapValue<T>(val: unknown, fallback: T): T {
  if (val !== undefined && typeof val === 'object' && val !== null && 'get' in val && typeof (val as { get: unknown }).get === 'function') {
    const extracted = (val as { get: () => unknown }).get()
    return (extracted ?? fallback) as T
  }
  return (val ?? fallback) as T
}

/** Resolves partial configuration with full fallback defaults. */
function resolveConfig(config: AgentStatusMonitorConfig = {}): ResolvedAgentStatusMonitorConfig {
  const summarizer = config.summarizer ?? {}
  const triggers = config.triggers ?? {}
  const presentation = config.presentation ?? {}

  return {
    triggers: {
      mode: unwrapValue(triggers.mode, 'on_demand') as 'auto' | 'on_demand',
      intervalMinutes: unwrapValue(triggers.intervalMinutes, 5),
      cooldownSeconds: unwrapValue(triggers.cooldownSeconds, 200),
      stepThreshold: unwrapValue(triggers.stepThreshold, 30),
      longToolThresholdSeconds: unwrapValue(triggers.longToolThresholdSeconds, 90),
    },
    summarizer: {
      mode: unwrapValue(summarizer.mode, 'inherit'),
      ...(summarizer.provider !== undefined ? { provider: unwrapValue(summarizer.provider, undefined) } : {}),
      ...(summarizer.model !== undefined ? { model: unwrapValue(summarizer.model, undefined) } : {}),
      language: unwrapValue(summarizer.language, 'ru') as 'auto' | 'ru' | 'en' | 'zh',
      systemPrompt: unwrapValue(summarizer.systemPrompt, DEFAULT_SUMMARIZER_SYSTEM_PROMPT),
    },
    presentation: {
      showToolBadges: unwrapValue(presentation.showToolBadges, true),
      maxTokens: unwrapValue(presentation.maxTokens, 300),
    },
  }
}

/** Active monitoring state per session. */
interface MonitoredSession {
  session: Session
  collector: ActivityCollector
  agent?: Agent | undefined
  generating: boolean
}

/**
 * Host entry point for Agent Activity Status Monitor.
 */
export function apply(ctx: Context, inputConfig: AgentStatusMonitorConfig = {}): void {
  const resolvedConfig = resolveConfig(inputConfig)
  const triggerEngine = new TriggerEngine(resolvedConfig.triggers)
  const sessionMap = new Map<string, MonitoredSession>()

  let activeLlmCtx: Context | undefined
  if (typeof ctx.inject === 'function') {
    ctx.inject(['llm'], (scoped) => {
      activeLlmCtx = scoped
      scoped.effect(() => () => {
        if (activeLlmCtx === scoped) activeLlmCtx = undefined
      }, 'agent-status-monitor: llm scope')
    })
  }

  let activeAgentsCtx: Context | undefined
  if (typeof ctx.inject === 'function') {
    ctx.inject(['agents'], (scoped) => {
      activeAgentsCtx = scoped
      scoped.effect(() => () => {
        if (activeAgentsCtx === scoped) activeAgentsCtx = undefined
      }, 'agent-status-monitor: agents scope')
    })
  }

  let activeDefaultModelCtx: Context | undefined
  if (typeof ctx.inject === 'function') {
    ctx.inject(['agentDefaultModel'], (scoped) => {
      activeDefaultModelCtx = scoped
      scoped.effect(() => () => {
        if (activeDefaultModelCtx === scoped) activeDefaultModelCtx = undefined
      }, 'agent-status-monitor: agentDefaultModel scope')
    })
  }

  function resolveAgent(sessionId: string): Agent | undefined {
    const agents = activeAgentsCtx?.agents
      ?? (ctx.get ? ctx.get('agents') : (ctx as unknown as { agents?: { get: (id: SessionId) => Agent | undefined } }).agents)
    if (agents && typeof agents.get === 'function') {
      return agents.get(sessionId as SessionId)
    }
    return undefined
  }

  function getOrCreateSession(session: Session, agent?: Agent): MonitoredSession {
    const resolvedAgent = agent ?? resolveAgent(session.id)

    let entry = sessionMap.get(session.id)
    if (entry === undefined) {
      entry = {
        session,
        collector: new ActivityCollector(),
        agent: resolvedAgent,
        generating: false,
      }
      sessionMap.set(session.id, entry)
    } else if (resolvedAgent !== undefined && entry.agent === undefined) {
      entry.agent = resolvedAgent
    }
    return entry
  }

  async function emitCard(entry: MonitoredSession, reason: StatusCardTriggerReason): Promise<StatusCardPayload | undefined> {
    if (entry.generating) return undefined
    entry.generating = true

    if (entry.agent === undefined) {
      entry.agent = resolveAgent(entry.session.id)
    }

    try {
      const now = Date.now()
      const snapshot: CollectorSnapshot = entry.collector.getSnapshot(now)
      const effectiveCtx = activeLlmCtx ?? activeDefaultModelCtx ?? ctx
      const { summary, activeOperation, tokenUsage } = await generateStatusSummary({
        snapshot,
        config: resolvedConfig,
        reason,
        ctx: effectiveCtx,
        agent: entry.agent,
      })

      const payload: StatusCardPayload = {
        cardId: `card-${now}-${Math.random().toString(36).slice(2, 8)}`,
        turn: entry.collector.turn,
        step: entry.collector.step,
        createdAt: now,
        elapsedSeconds: Math.max(0, Math.floor((now - entry.collector.turnStartTime) / 1000)),
        triggerReason: reason,
        summary,
        ...(activeOperation !== undefined ? { activeOperation } : {}),
        metrics: entry.collector.getMetrics(),
        ...(tokenUsage !== undefined ? { tokenUsage } : {}),
      }

      entry.session.append('agent/status-card', payload)
      entry.collector.markCardEmitted(reason, now)
      return payload
    } catch (err) {
      ctx.logger.warn('agent-status-monitor: failed to emit status card:', err)
      return undefined
    } finally {
      entry.generating = false
    }
  }

  // 1. Tool execution start hook
  ctx.on('tools/execute', async (exec, next) => {
    const session = exec.agent?.session
    if (session !== undefined) {
      const entry = getOrCreateSession(session, exec.agent)
      const id = String(exec.token)
      entry.collector.onToolStart(id, exec.name, exec.arguments as Record<string, unknown> | undefined)
    }
    return next()
  })

  // 2. Tool result outcome hook
  ctx.on('tools/result', (exec, result) => {
    const session = exec.agent?.session
    if (session !== undefined) {
      const entry = getOrCreateSession(session, exec.agent)
      const id = String(exec.token)
      entry.collector.onToolResult(id, exec.name, result.isError)
    }
  })

  // 3. Session lifecycle and progress events
  ctx.on('session/event', (session, event) => {
    const entry = getOrCreateSession(session)
    const time = event.time

    switch (event.type) {
      case 'turn/start':
        entry.collector.onTurnStart(event.data.turn, time)
        break
      case 'turn/end':
        entry.collector.onTurnEnd(event.data.turn, (event.data as { reason?: unknown }).reason, time)
        break
      case 'step/start':
        entry.collector.onStepStart(event.data.turn, event.data.step, time)
        break
      case 'step/end': {
        entry.collector.onStepEnd(event.data.turn, event.data.step, time)
        // Check for step burst trigger
        const trigger = triggerEngine.evaluate(entry.collector.getSnapshot(time), time)
        if (trigger.shouldTrigger && trigger.reason !== undefined) {
          void emitCard(entry, trigger.reason)
        }
        break
      }
      case 'todo/write': {
        const rawTodos = (event.data as { todos?: readonly { content: string; status: 'pending' | 'in_progress' | 'completed' }[] }).todos ?? []
        const todos: TodoItemSnapshot[] = rawTodos.map(t => ({
          content: t.content,
          status: t.status,
        }))
        const { milestoneTriggered } = entry.collector.onTodoUpdate(todos, time)
        if (milestoneTriggered) {
          const trigger = triggerEngine.evaluate(entry.collector.getSnapshot(time), time, { isMilestone: true })
          if (trigger.shouldTrigger && trigger.reason !== undefined) {
            void emitCard(entry, trigger.reason)
          }
        }
        break
      }
      default:
        break
    }
  })

  // 4. Watchdog timer for periodic interval and long-running tools
  const watchdogTimer = setInterval(() => {
    const now = Date.now()
    for (const entry of sessionMap.values()) {
      if (entry.generating) continue
      const snapshot = entry.collector.getSnapshot(now)
      const trigger = triggerEngine.evaluate(snapshot, now)
      if (trigger.shouldTrigger && trigger.reason !== undefined) {
        void emitCard(entry, trigger.reason)
      }
    }
  }, 5000)

  // 5. Clean up session state on disposal to prevent memory leaks
  ctx.on('session/disposed', (session) => {
    sessionMap.delete(session.id)
  })

  // 6. Register slash command /status for on-demand status card emission
  let unregisterCommand: (() => void) | void

  const registerStatusCommand = (commandsService: {
    register: (def: {
      name: string
      description: string
      handler: (inv: unknown) => Promise<{ kind: 'success'; text: string }> | { kind: 'success'; text: string }
    }) => (() => void) | void
  }) => {
    return commandsService.register({
      name: 'status',
      description: 'Generate agent activity status card on demand',
      handler: async (inv: unknown) => {
        const agent = (inv && typeof inv === 'object' && 'agent' in inv && (inv as { agent?: unknown }).agent
          ? (inv as { agent: Agent }).agent
          : inv) as Agent
        const entry = getOrCreateSession(agent.session, agent)
        const payload = await emitCard(entry, 'manual')
        return { kind: 'success', text: payload ? 'Status card emitted.' : 'Status card generation skipped.' }
      },
    })
  }

  let directRegistered = false
  try {
    const directCommands = (ctx as unknown as { commands?: Parameters<typeof registerStatusCommand>[0] }).commands
    if (directCommands && typeof directCommands.register === 'function') {
      unregisterCommand = registerStatusCommand(directCommands)
      directRegistered = true
    }
  } catch {
    // Cordis proxy throws if 'commands' is not in this fiber's inject
  }

  if (!directRegistered && typeof ctx.inject === 'function') {
    ctx.inject(['commands'], (commandCtx: Context) => {
      try {
        const commands = (commandCtx as unknown as { commands?: Parameters<typeof registerStatusCommand>[0] }).commands
        if (commands && typeof commands.register === 'function') {
          const dispose = registerStatusCommand(commands)
          if (typeof dispose === 'function') {
            commandCtx.effect(() => dispose, 'agent-status-monitor status command')
          }
        }
      } catch {
        // Ignored if commands service is unavailable
      }
    })
  }

  // Clean up on fiber disposal
  ctx.effect(() => () => {
    clearInterval(watchdogTimer)
    sessionMap.clear()
    if (typeof unregisterCommand === 'function') {
      unregisterCommand()
      unregisterCommand = undefined
    }
  }, 'agent-status-monitor cleanup')
}
