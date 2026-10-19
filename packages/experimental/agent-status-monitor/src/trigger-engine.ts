import type { CollectorSnapshot } from './collector.ts'
import type { StatusCardTriggerReason, TriggersConfig } from './types.ts'

/** Contextual hints passed to the trigger evaluation. */
export interface TriggerEvaluationContext {
  isMilestone?: boolean
  ignoreCooldown?: boolean
}

/** Result of checking whether a status card should be emitted. */
export interface TriggerEvaluationResult {
  shouldTrigger: boolean
  reason?: StatusCardTriggerReason
  suppressedByCooldown?: boolean
  details?: string
}

/**
 * Pure evaluation function for checking whether trigger conditions are met.
 */
export function evaluateTriggerCondition(
  snapshot: CollectorSnapshot,
  config: TriggersConfig,
  now: number = Date.now(),
  context?: TriggerEvaluationContext,
): TriggerEvaluationResult {
  // 0. In on_demand mode, all automatic triggers (milestone, tool, step, timer) are suppressed
  if (config.mode === 'on_demand') {
    return {
      shouldTrigger: false,
    }
  }

  const cooldownMs = config.cooldownSeconds * 1000
  const lastEmitted = snapshot.lastEmittedCardTime
  const hasEmittedBefore = lastEmitted !== undefined
  const timeSinceLastCardMs = lastEmitted !== undefined ? now - lastEmitted : Infinity

  // 1. Check cooldown protection unless explicitly bypassed
  if (hasEmittedBefore && !context?.ignoreCooldown && timeSinceLastCardMs < cooldownMs) {
    return {
      shouldTrigger: false,
      suppressedByCooldown: true,
      details: `Cooldown active: ${Math.ceil((cooldownMs - timeSinceLastCardMs) / 1000)}s remaining`,
    }
  }

  // 2. Milestone transition (todo item completed)
  if (context?.isMilestone) {
    return {
      shouldTrigger: true,
      reason: 'milestone',
      details: 'Milestone reached (task completed)',
    }
  }

  // 3. Long-running tool execution (dormant when no turn is active)
  if (snapshot.isTurnActive && snapshot.activeTool !== undefined) {
    const activeToolDurationMs = now - snapshot.activeTool.startTime
    const longToolMs = config.longToolThresholdSeconds * 1000
    if (activeToolDurationMs >= longToolMs) {
      return {
        shouldTrigger: true,
        reason: 'long_tool',
        details: `Tool "${snapshot.activeTool.toolName}" running for ${Math.floor(activeToolDurationMs / 1000)}s (threshold: ${config.longToolThresholdSeconds}s)`,
      }
    }
  }

  // 4. Step burst threshold
  if (snapshot.stepsSinceLastCard >= config.stepThreshold) {
    return {
      shouldTrigger: true,
      reason: 'step_threshold',
      details: `${snapshot.stepsSinceLastCard} steps completed since last card (threshold: ${config.stepThreshold})`,
    }
  }

  // 5. Watchdog interval timer (dormant when no turn is active)
  if (snapshot.isTurnActive) {
    const baselineTime = snapshot.lastEmittedCardTime ?? snapshot.turnStartTime
    const timeSinceBaselineMs = now - baselineTime
    const intervalMs = config.intervalMinutes * 60 * 1000
    if (timeSinceBaselineMs >= intervalMs) {
      return {
        shouldTrigger: true,
        reason: 'timer',
        details: `${Math.floor(timeSinceBaselineMs / 60000)}m elapsed since baseline (interval: ${config.intervalMinutes}m)`,
      }
    }
  }

  return {
    shouldTrigger: false,
  }
}

/** State-aware hybrid trigger engine. */
export class TriggerEngine {
  constructor(public config: TriggersConfig) {}

  updateConfig(config: Partial<TriggersConfig>): void {
    this.config = {
      ...this.config,
      ...config,
    }
  }

  evaluate(
    snapshot: CollectorSnapshot,
    now: number = Date.now(),
    context?: TriggerEvaluationContext,
  ): TriggerEvaluationResult {
    return evaluateTriggerCondition(snapshot, this.config, now, context)
  }
}
