/** UI Component for rendering an agent status card in the conversation chat. */
import { memo, useCallback, useMemo, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconClockOutlineRegular,
  IconQuestionOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { StatusCardPayload } from '../types.ts'
import { en, type StatusCardKey } from './locales.ts'
import css from './StatusCardView.module.css'

export type StatusCardViewProps =
  PropsRuntime<'conversation.chat.node', 'agent-status-card'>
  & Partial<PropsLocale<'agentStatusCard'>>

/** Format seconds into a compact readable string (e.g., "45s", "2m 05s"). */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.floor(seconds))}s`
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}m ${secs.toString().padStart(2, '0')}s`
}

/** Format token usage breakdown or heuristic label. */
export function formatTokenUsage(usage?: StatusCardPayload['tokenUsage']): string {
  if (!usage || usage.isHeuristic) {
    const total = usage?.totalTokens ?? 0
    return `Heuristic (${total})`
  }
  return `${usage.totalTokens} (${usage.inputTokens} / ${usage.outputTokens})`
}

/** Construct multiline meta tooltip content. */
export function buildMetaTooltip(
  data: StatusCardPayload,
  triggerLabel: string,
  formattedElapsed: string,
  translate: (key: StatusCardKey, params?: Record<string, string | number>) => string,
): string {
  const tokenStr = formatTokenUsage(data.tokenUsage)
  return [
    translate('meta.cardId', { id: data.cardId }),
    translate('meta.trigger', { reason: triggerLabel }),
    translate('meta.turn', { turn: data.turn }),
    translate('meta.step', { step: data.step }),
    translate('meta.elapsed', { elapsed: formattedElapsed }),
    translate('meta.tokens', { tokens: tokenStr }),
  ].join('\n')
}

/** Parse active operation string into tool name and input summary. */
export function parseActiveOperation(activeOp: string): { toolName: string; inputSummary: string | undefined } {
  const splitIndex = activeOp.indexOf(': ')
  if (splitIndex > 0) {
    return {
      toolName: activeOp.slice(0, splitIndex),
      inputSummary: activeOp.slice(splitIndex + 2),
    }
  }
  return {
    toolName: activeOp,
    inputSummary: undefined,
  }
}

/**
 * Keyed chat node component rendered in `conversation.chat.node` slot for `'agent-status-card'`.
 */
export const StatusCardView = memo(function StatusCardView(props: StatusCardViewProps) {
  const { node, t } = props
  const data: StatusCardPayload = node.data
  const [expanded, setExpanded] = useState(true)
  const [toolsExpanded, setToolsExpanded] = useState(false)

  const translate = useCallback((key: StatusCardKey, params?: Record<string, string | number>): string => {
    if (t) {
      const res = t(key, params)
      if (res && res !== key) return res
    }
    const template = en[key]
    if (!params) return template
    const paramMap = new Map<string, string | number>(Object.entries(params))
    return template.replace(/{([a-zA-Z0-9_-]+)}/g, (_match: string, k: string) => {
      const val = paramMap.get(k)
      return val !== undefined ? String(val) : ''
    })
  }, [t])

  const triggerKey = (`trigger.${data.triggerReason}`) as StatusCardKey
  const triggerLabel = translate(triggerKey)
  const formattedElapsed = formatDuration(data.elapsedSeconds)

  const metaTooltipText = useMemo(() => {
    return buildMetaTooltip(data, triggerLabel, formattedElapsed, translate)
  }, [data, triggerLabel, formattedElapsed, translate])

  const activeOpParsed = useMemo(() => {
    return data.activeOperation ? parseActiveOperation(data.activeOperation) : null
  }, [data.activeOperation])

  const toolEntries = useMemo(() => {
    return Object.entries(data.metrics.toolsUsed)
  }, [data.metrics.toolsUsed])

  const totalTools = useMemo(() => {
    return toolEntries.reduce((sum, [, count]) => sum + count, 0)
  }, [toolEntries])

  const todoPercent = useMemo(() => {
    const todo = data.metrics.todoProgress
    if (!todo || todo.total <= 0) return 0
    return Math.min(100, Math.max(0, Math.round((todo.completed / todo.total) * 100)))
  }, [data.metrics.todoProgress])

  return (
    <div
      className={css.card}
      data-agent-status-card={data.cardId}
      data-reason={data.triggerReason}
      data-expanded={expanded ? 'true' : 'false'}
      role="region"
      aria-label={translate('card.title')}
    >
      <div className={css.header}>
        <div className={css.headerLeading}>
          <IconClockOutlineRegular size={15} />
          <span className={css.pulseDot} />
        </div>
        <span className={css.title}>{translate('card.title')}</span>

        <div className={css.badgeGroup}>
          <span className={css.elapsedBadge} title="Elapsed time">
            {formattedElapsed}
          </span>
          <span className={css.triggerChip} data-reason={data.triggerReason}>
            {triggerLabel}
          </span>
          <button
            type="button"
            className={css.toggleButton}
            onClick={() => { setExpanded(prev => !prev) }}
            aria-expanded={expanded}
            aria-label={expanded ? translate('toggle.collapse') : translate('toggle.expand')}
          >
            {expanded ? <IconChevronDownOutlineRegular size={14} /> : <IconChevronRightOutlineRegular size={14} />}
          </button>
        </div>
      </div>

      {!expanded && data.summary.inProgress && (
        <div
          className={css.collapsedPreview}
          data-testid="collapsed-preview"
          role="button"
          tabIndex={0}
          onClick={() => { setExpanded(true) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setExpanded(true)
            }
          }}
        >
          <span className={css.inProgressIcon}>❯ </span>
          {data.summary.inProgress}
        </div>
      )}

      {expanded && (
        <div className={css.body}>
          {data.summary.accomplished.length > 0 && (
            <div className={css.section} data-section="accomplished">
              <div className={css.sectionHeader}>
                <span className={css.checkIcon}>✓</span>
                <span>{translate('section.accomplished')}</span>
              </div>
              <ul className={css.accomplishedList}>
                {data.summary.accomplished.map((item, idx) => (
                  <li key={`${idx}-${item}`} className={css.accomplishedItem}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.summary.inProgress && (
            <div className={css.section} data-section="in-progress">
              <div className={css.sectionHeader}>
                <span className={css.inProgressIcon}>❯</span>
                <span>{translate('section.inProgress')}</span>
              </div>
              <div className={css.inProgressContent}>{data.summary.inProgress}</div>
            </div>
          )}

          {activeOpParsed && (
            <div className={css.activeOpBox} data-testid="active-operation">
              <div className={css.activeOpHeader}>
                <span className={css.pulseDot} />
                <span className={css.activeOpLabel}>{translate('section.activeOperation')}:</span>
                <span className={css.toolName}>{activeOpParsed.toolName}</span>
                <span className={css.opDuration}>
                  {translate('activeOp.running', { duration: formattedElapsed })}
                </span>
              </div>
              {activeOpParsed.inputSummary && (
                <div className={css.activeOpInput}>{activeOpParsed.inputSummary}</div>
              )}
            </div>
          )}

          <div className={css.metricsBar} data-testid="metrics-bar">
            {toolEntries.length > 0 && (
              <div className={css.collapsibleTools} data-testid="collapsible-tools">
                <button
                  type="button"
                  className={css.toolsToggleButton}
                  onClick={() => { setToolsExpanded(prev => !prev) }}
                  aria-expanded={toolsExpanded}
                  aria-label={toolsExpanded ? translate('toggle.collapse') : translate('toggle.expand')}
                  data-testid="tools-toggle"
                >
                  <span className={css.toolsToggleIcon}>🛠️</span>
                  <span className={css.toolsToggleText}>
                    {translate('metrics.toolsCount', { count: totalTools })}
                  </span>
                  <span className={css.toolsChevron} aria-hidden="true">
                    {toolsExpanded ? '▾' : '▸'}
                  </span>
                </button>
                {toolsExpanded && (
                  <div className={css.toolBadges} data-testid="tool-badges">
                    {toolEntries.map(([tool, count]: [string, number]) => (
                      <span key={tool} className={css.toolBadge}>
                        <span className={css.toolBadgeName}>{tool}</span>
                        <span className={css.toolBadgeCount}>{count}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {data.metrics.stepsCompleted > 0 && (
              <span className={css.stepsBadge} data-testid="steps-badge">
                {translate('metrics.steps', { count: data.metrics.stepsCompleted })}
              </span>
            )}

            {data.metrics.todoProgress && data.metrics.todoProgress.total > 0 && (
              <div className={css.todoProgressContainer} data-testid="todo-progress">
                <div className={css.todoProgressHeader}>
                  <span>
                    {translate('metrics.todos', {
                      completed: data.metrics.todoProgress.completed,
                      total: data.metrics.todoProgress.total,
                    })}
                  </span>
                  <span>{todoPercent}%</span>
                </div>
                <div className={css.progressBarTrack}>
                  <div className={css.progressBarFill} style={{ width: `${todoPercent}%` }} />
                </div>
              </div>
            )}

            <div className={css.metaTriggerWrapper}>
              <Tooltip label={metaTooltipText} side="top" align="end" openOnClick>
                <button
                  type="button"
                  className={css.metaTrigger}
                  data-testid="meta-trigger"
                  aria-label={translate('meta.info')}
                >
                  <IconQuestionOutlineRegular size={13} />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}
    </div>
  )
})
