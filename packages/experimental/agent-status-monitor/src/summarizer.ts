import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import {
  BlockAssembler,
  createUserMessage,
  type GenerateOptions,
  type RequestMessage,
} from '@deepseek-ai/dsh-llm'
import { deepFreeze } from '@deepseek-ai/dsh-util-values'
import type { CollectorSnapshot } from './collector.ts'
import {
  DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  type ResolvedAgentStatusMonitorConfig,
  type StatusCardTokenUsage,
  type StatusCardTriggerReason,
  type StatusSummary,
} from './types.ts'

/** Summary output alongside the active operation string. */
export interface SummaryResult {
  summary: StatusSummary
  activeOperation?: string | undefined
  tokenUsage?: StatusCardTokenUsage | undefined
}

/** Options provided to generate status summary. */
export interface GenerateSummaryOptions {
  snapshot: CollectorSnapshot
  config: ResolvedAgentStatusMonitorConfig
  reason: StatusCardTriggerReason
  ctx?: Context | undefined
  agent?: Agent | undefined
  signal?: AbortSignal | undefined
  timeoutMs?: number | undefined
}

/**
 * Generate a deterministic heuristic status summary without invoking LLMs.
 */
export function generateHeuristicSummary(
  snapshot: CollectorSnapshot,
  _reason: StatusCardTriggerReason,
): SummaryResult {
  // 1. Accomplished points
  const accomplished: string[] = []

  const completedTodos = snapshot.todos.filter(t => t.status === 'completed')
  if (completedTodos.length > 0) {
    for (const todo of completedTodos.slice(-4)) {
      accomplished.push(todo.content)
    }
  } else {
    // Derive from recent successful tool calls
    const successfulTools = snapshot.recentTools.filter(t => !t.isError)
    const seen = new Set<string>()

    for (let i = successfulTools.length - 1; i >= 0 && accomplished.length < 3; i--) {
      const tool = successfulTools[i]
      if (tool === undefined) continue

      let text: string
      if (tool.toolName === 'bash') {
        const rawCmd = typeof tool.input?.command === 'string' ? tool.input.command.trim().split('\n')[0] : ''
        const cmd = rawCmd ?? ''
        text = cmd.length > 0 ? `Executed shell command: ${cmd.length > 40 ? `${cmd.slice(0, 37)}...` : cmd}` : 'Executed shell command'
      } else if (tool.toolName === 'read') {
        const path = typeof tool.input?.file_path === 'string' ? tool.input.file_path : ''
        text = path.length > 0 ? `Inspected file: ${path}` : 'Inspected file'
      } else if (tool.toolName === 'edit') {
        const path = typeof tool.input?.file_path === 'string' ? tool.input.file_path : ''
        text = path.length > 0 ? `Modified file: ${path}` : 'Modified file'
      } else if (tool.toolName === 'write') {
        const path = typeof tool.input?.file_path === 'string' ? tool.input.file_path : ''
        text = path.length > 0 ? `Wrote file: ${path}` : 'Wrote file'
      } else {
        text = `Completed ${tool.toolName} operation`
      }

      if (!seen.has(text)) {
        seen.add(text)
        accomplished.unshift(text)
      }
    }

    if (accomplished.length === 0) {
      accomplished.push('Started task execution')
    }
  }

  // 2. In progress description
  let inProgress: string
  let activeOperation: string | undefined

  if (snapshot.activeTool !== undefined) {
    const { toolName, inputSummary } = snapshot.activeTool
    activeOperation = inputSummary ? `${toolName}: ${inputSummary}` : toolName
    inProgress = `Executing tool "${toolName}"${inputSummary ? ` (${inputSummary})` : ''}...`
  } else {
    const inProgressTodo = snapshot.todos.find(t => t.status === 'in_progress')
    if (inProgressTodo !== undefined) {
      inProgress = `Working on: ${inProgressTodo.content}`
    } else {
      const pendingTodo = snapshot.todos.find(t => t.status === 'pending')
      if (pendingTodo !== undefined) {
        inProgress = `Preparing: ${pendingTodo.content}`
      } else if (snapshot.recentTools.length > 0) {
        inProgress = 'Proceeding with next step based on recent actions'
      } else {
        inProgress = 'Processing next step'
      }
    }
  }

  return {
    summary: {
      accomplished,
      inProgress,
    },
    activeOperation,
    tokenUsage: {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      isHeuristic: true,
    },
  }
}

/** Resolves an explicit language instruction line to append to the prompt. */
export function getLanguageInstruction(language?: string): string | undefined {
  if (!language || language === 'auto') return undefined
  switch (language) {
    case 'ru':
      return 'Respond in Russian'
    case 'zh':
      return 'Respond in Chinese'
    case 'en':
      return 'Respond in English'
    default:
      return undefined
  }
}

/** Formats recent collector activity into a structured prompt for the summarizer LLM. */
export function formatPromptForLlm(
  snapshot: CollectorSnapshot,
  reason: StatusCardTriggerReason,
  language?: string,
): string {
  const lines: string[] = []
  lines.push(`Trigger reason: ${reason}`)
  lines.push(`Current turn: ${snapshot.turn}, Step: ${snapshot.step}, Elapsed time: ${snapshot.elapsedSeconds}s`)

  if (snapshot.activeTool !== undefined) {
    lines.push(`Active running tool: ${snapshot.activeTool.toolName}${snapshot.activeTool.inputSummary ? ` with input: ${snapshot.activeTool.inputSummary}` : ''}`)
  }

  if (snapshot.todos.length > 0) {
    lines.push('Current Todo List:')
    for (const todo of snapshot.todos) {
      lines.push(`- [${todo.status}] ${todo.content}`)
    }
  }

  if (snapshot.recentTools.length > 0) {
    lines.push('Recent Tool Invocations:')
    for (const tool of snapshot.recentTools.slice(-8)) {
      const status = tool.isError ? 'FAILED' : 'SUCCESS'
      const dur = tool.durationMs !== undefined ? `${tool.durationMs}ms` : 'in-progress'
      lines.push(`- ${tool.toolName} (${status}, ${dur})`)
    }
  }

  const langInstruction = getLanguageInstruction(language)
  if (langInstruction !== undefined) {
    lines.push(langInstruction)
  }

  return lines.join('\n')
}

export const SUMMARIZER_SYSTEM_PROMPT = DEFAULT_SUMMARIZER_SYSTEM_PROMPT

/**
 * Parses raw JSON output from the summarizer LLM.
 */
function parseLlmSummaryJson(text: string): StatusSummary | undefined {
  try {
    const trimmed = text.trim()
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start === -1 || end === -1 || end <= start) return undefined

    const jsonStr = trimmed.slice(start, end + 1)
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>

    if (!Array.isArray(parsed.accomplished) || typeof parsed.inProgress !== 'string') {
      return undefined
    }

    const accomplished = parsed.accomplished
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map(item => item.trim())

    const inProgress = parsed.inProgress.trim()

    if (accomplished.length === 0 || inProgress.length === 0) {
      return undefined
    }

    return {
      accomplished: accomplished.slice(0, 5),
      inProgress,
    }
  } catch {
    return undefined
  }
}

/**
 * Resolves target provider and model for out-of-band summarization.
 */
function resolveRoute(
  config: ResolvedAgentStatusMonitorConfig,
  agent?: Agent,
  ctx?: Context,
): { provider: string; model: string } | undefined {
  if (config.summarizer.mode === 'custom' && config.summarizer.provider && config.summarizer.model) {
    return {
      provider: config.summarizer.provider,
      model: config.summarizer.model,
    }
  }

  // Inherit from active session request or agent options
  const latest = agent?.session.requestHeader()?.config
  if (latest !== undefined && latest.provider.length > 0 && latest.model.length > 0) {
    return { provider: latest.provider, model: latest.model }
  }

  if (agent !== undefined && agent.options.provider && agent.options.model) {
    return { provider: agent.options.provider, model: agent.options.model }
  }

  // Fallback to agentDefaultModel service
  const agentDefaultModel = ctx?.get
    ? ctx.get('agentDefaultModel')
    : (ctx as unknown as { agentDefaultModel?: { currentSelection?: () => { provider?: string; model?: string } } })?.agentDefaultModel
  if (agentDefaultModel && typeof agentDefaultModel.currentSelection === 'function') {
    const sel = agentDefaultModel.currentSelection()
    if (sel && sel.provider && sel.model) {
      return { provider: sel.provider, model: sel.model }
    }
  }

  return undefined
}

/**
 * Generates an out-of-band activity summary using LLM if available,
 * with guaranteed fallback to heuristic summary.
 */
export async function generateStatusSummary(options: GenerateSummaryOptions): Promise<SummaryResult> {
  const { snapshot, config, reason, ctx, agent, signal } = options
  const fallback = generateHeuristicSummary(snapshot, reason)

  const llm = ctx?.get ? ctx.get('llm') : (ctx as unknown as { llm?: unknown })?.llm
  if (llm === undefined) {
    return fallback
  }

  const route = resolveRoute(config, agent, ctx)
  if (route === undefined) {
    return fallback
  }

  // LLM call is strictly out-of-band with a bounded deadline (default 10s)
  const controller = new AbortController()
  const timeoutMs = options.timeoutMs ?? 10000
  const timeoutId = setTimeout(() => { controller.abort() }, timeoutMs)

  if (signal?.aborted) {
    controller.abort(signal.reason)
  }

  const abortListener = (): void => { controller.abort(signal?.reason) }
  signal?.addEventListener('abort', abortListener)

  try {
    const promptText = formatPromptForLlm(snapshot, reason, config.summarizer.language)
    const messages: RequestMessage[] = [
      createUserMessage({
        content: [{ type: 'text', text: promptText }],
        source: { kind: 'agent-status-monitor' },
      }),
    ]

    const systemPrompt = (typeof config.summarizer.systemPrompt === 'string' && config.summarizer.systemPrompt.trim().length > 0)
      ? config.summarizer.systemPrompt
      : DEFAULT_SUMMARIZER_SYSTEM_PROMPT

    const genOptions: GenerateOptions = deepFreeze({
      provider: route.provider,
      model: route.model,
      system: systemPrompt,
      messages,
      maxTokens: config.presentation.maxTokens,
      signal: controller.signal,
    })

    const assembler = new BlockAssembler()
    for await (const chunk of (llm as { stream: (opts: GenerateOptions) => AsyncIterable<unknown> }).stream(genOptions)) {
      controller.signal.throwIfAborted()
      assembler.push(chunk as never)
    }

    const blocks = assembler.blocks()
    const text = blocks
      .filter((b): b is Extract<(typeof blocks)[number], { type: 'text' }> => b.type === 'text')
      .map(b => b.text)
      .join('')

    const parsed = parseLlmSummaryJson(text)
    if (parsed !== undefined) {
      const usage = assembler.usage
      const inputTokens = usage?.inputTokens ?? 0
      const outputTokens = usage?.outputTokens ?? 0
      const totalTokens = usage?.totalTokens ?? (inputTokens + outputTokens)

      return {
        summary: parsed,
        activeOperation: fallback.activeOperation,
        tokenUsage: {
          inputTokens,
          outputTokens,
          totalTokens,
          isHeuristic: false,
        },
      }
    }

    return fallback
  } catch (err) {
    ctx?.logger?.warn?.('agent-status-monitor: LLM summary generation failed, falling back to heuristic:', err)
    return fallback
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', abortListener)
  }
}
