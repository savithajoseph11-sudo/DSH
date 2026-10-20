/** Composer dock pill button for triggering an on-demand status check. */

import { useState, type ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { en, type StatusCardKey } from './locales.ts'
import { StatusMonitorIcon } from './StatusMonitorIcon.tsx'
import css from './StatusTriggerPill.module.css'

/** Injected face provided to StatusTriggerPill by composer dock registration. */
export interface StatusTriggerPillInjected {
  triggerStatus?: () => Promise<string | null | void>
}

/** Props accepted by StatusTriggerPill. */
export type StatusTriggerPillProps =
  Partial<PropsRuntime<'conversation.composer.dock'>>
  & Partial<PropsLocale<'agentStatusCard'>>
  & Partial<InjectFace<StatusTriggerPillInjected>>
  & {
    triggerStatus?: () => Promise<string | null | void>
    loading?: boolean
    icon?: ReactNode
  }

/** Default English dictionary fallback. */
function defaultT(key: StatusCardKey): string {
  return en[key] ?? key
}

/**
 * StatusTriggerPill renders an interactive pill button inside the conversation composer dock.
 * Clicking triggers /status command via injected face or prop and renders loading state.
 */
export function StatusTriggerPill(props: StatusTriggerPillProps) {
  const t = props.t ?? defaultT
  const [internalLoading, setInternalLoading] = useState(false)
  const isLoading = props.loading !== undefined ? props.loading : internalLoading

  const label = isLoading ? t('dock.triggering') : t('dock.status')
  const tooltip = t('dock.triggerTooltip')

  const triggerStatus = props.triggerStatus

  const handleClick = async () => {
    if (isLoading || !triggerStatus) return
    setInternalLoading(true)
    try {
      await triggerStatus()
    } finally {
      setInternalLoading(false)
    }
  }

  return (
    <Tooltip label={tooltip} side="top">
      <button
        type="button"
        className={css.pill}
        onClick={handleClick}
        disabled={isLoading}
        aria-label={label}
        title={tooltip}
        data-composer-stat="agent-status-trigger"
      >
        <span className={`${css.icon}${isLoading ? ` ${css.pulsing}` : ''}`} aria-hidden="true">
          {props.icon ?? <StatusMonitorIcon size={14} />}
        </span>
        <span className={css.label}>{label}</span>
      </button>
    </Tooltip>
  )
}
