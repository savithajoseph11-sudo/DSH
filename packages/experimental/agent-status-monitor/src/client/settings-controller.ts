/** Staged configuration form controller for Agent Status Monitor. */

import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  SettingsFormModel,
  type SettingsFieldSpec,
  type SettingsFieldState,
  type SettingsFormActions,
  type SettingsFormPathOp,
  type SettingsFormScope,
  type SettingsFormScopeSnapshot,
  type SettingsFormShell,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  type AgentStatusMonitorConfig,
} from '../types.ts'

/** Configuration namespace matching the plugin's Host entry. */
export const AGENT_STATUS_MONITOR_NS = 'agent-status-monitor'

/** Form state rendered by StatusMonitorSettingsCard. */
export interface StatusMonitorSettingsCardState extends SettingsFormShell {
  'triggers.mode': SettingsFieldState
  'triggers.intervalMinutes': SettingsFieldState
  'triggers.cooldownSeconds': SettingsFieldState
  'triggers.stepThreshold': SettingsFieldState
  'triggers.longToolThresholdSeconds': SettingsFieldState
  'summarizer.mode': SettingsFieldState
  'summarizer.provider': SettingsFieldState
  'summarizer.model': SettingsFieldState
  'summarizer.language': SettingsFieldState
  'summarizer.systemPrompt': SettingsFieldState
  'presentation.showToolBadges': SettingsFieldState
  'presentation.maxTokens': SettingsFieldState
}

/** One candidate model available in the DSH host runtime. */
export interface RegisteredModelCandidate {
  provider: string
  providerName: string
  model: string
  modelName: string
}

/** Injected face exposing the reactive snapshot and form actions. */
export interface StatusMonitorSettingsCardFace extends SettingsFormActions {
  hooks: {
    statusMonitorSettings: SnapshotStore<StatusMonitorSettingsCardState>
  }
  resetSystemPrompt?: () => void
  modelCandidates?: readonly RegisteredModelCandidate[]
}

/** Bounded integer field specification with range validation. */
function boundedIntegerField(
  field: string,
  min: number,
  max: number,
  fallbackDefault?: number,
): SettingsFieldSpec {
  return {
    field,
    format: (value) => {
      if (typeof value === 'number' && Number.isFinite(value)) return String(value)
      if (fallbackDefault !== undefined) return String(fallbackDefault)
      return ''
    },
    parse: (text) => {
      const trimmed = text.trim()
      if (trimmed === '') return { kind: 'clear' }
      const parsed = Number(trimmed)
      if (!Number.isSafeInteger(parsed) || Object.is(parsed, -0)) return undefined
      if (parsed < min || parsed > max) return undefined
      return { kind: 'set', value: parsed }
    },
  }
}

/** Summarizer mode field specification. */
function modeField(field: string): SettingsFieldSpec {
  return {
    field,
    format: value => (value === 'custom' ? 'custom' : 'inherit'),
    parse: (text) => {
      const trimmed = text.trim()
      if (trimmed === '') return { kind: 'clear' }
      if (trimmed === 'inherit' || trimmed === 'custom') return { kind: 'set', value: trimmed }
      return undefined
    },
  }
}

/** Free-text field specification. */
function textField(field: string): SettingsFieldSpec {
  return {
    field,
    format: value => (typeof value === 'string' ? value : ''),
    parse: (text) => {
      const trimmed = text.trim()
      return trimmed === '' ? { kind: 'clear' } : { kind: 'set', value: trimmed }
    },
  }
}

/** Boolean checkbox field specification. */
function booleanField(field: string, defaultValue = true): SettingsFieldSpec {
  return {
    field,
    format: (value) => {
      if (typeof value === 'boolean') return value ? 'true' : 'false'
      return defaultValue ? 'true' : 'false'
    },
    parse: (text) => {
      const trimmed = text.trim().toLowerCase()
      if (trimmed === '') return { kind: 'clear' }
      if (trimmed === 'true') return { kind: 'set', value: true }
      if (trimmed === 'false') return { kind: 'set', value: false }
      return undefined
    },
  }
}

/** Trigger mode field specification. */
function triggerModeField(field: string): SettingsFieldSpec {
  return {
    field,
    format: value => (value === 'auto' ? 'auto' : 'on_demand'),
    parse: (text) => {
      const trimmed = text.trim()
      if (trimmed === '') return { kind: 'clear' }
      if (trimmed === 'auto' || trimmed === 'on_demand') return { kind: 'set', value: trimmed }
      return undefined
    },
  }
}

/** Summarizer language field specification. */
function languageField(field: string): SettingsFieldSpec {
  const allowed = new Set(['auto', 'ru', 'en', 'zh'])
  return {
    field,
    format: value => (typeof value === 'string' && allowed.has(value) ? value : 'ru'),
    parse: (text) => {
      const trimmed = text.trim()
      if (trimmed === '') return { kind: 'clear' }
      if (allowed.has(trimmed)) return { kind: 'set', value: trimmed }
      return undefined
    },
  }
}

/** System prompt field specification. */
function systemPromptField(field: string): SettingsFieldSpec {
  return {
    field,
    format: value => (typeof value === 'string' && value.length > 0 ? value : DEFAULT_SUMMARIZER_SYSTEM_PROMPT),
    parse: (text) => {
      const trimmed = text.trim()
      return trimmed === '' ? { kind: 'clear' } : { kind: 'set', value: text }
    },
  }
}

/** Creates field specifications for all configuration fields. */
export function createFieldSpecs(): SettingsFieldSpec[] {
  return [
    triggerModeField('triggers.mode'),
    boundedIntegerField('triggers.intervalMinutes', 1, 30, 5),
    boundedIntegerField('triggers.cooldownSeconds', 30, 600, 200),
    boundedIntegerField('triggers.stepThreshold', 3, 50, 30),
    boundedIntegerField('triggers.longToolThresholdSeconds', 15, 600, 90),
    modeField('summarizer.mode'),
    textField('summarizer.provider'),
    textField('summarizer.model'),
    languageField('summarizer.language'),
    systemPromptField('summarizer.systemPrompt'),
    booleanField('presentation.showToolBadges', true),
    boundedIntegerField('presentation.maxTokens', 50, 2000, 300),
  ]
}

interface FlatTarget {
  triggers?: {
    mode?: string
    intervalMinutes?: number
    cooldownSeconds?: number
    stepThreshold?: number
    longToolThresholdSeconds?: number
  }
  summarizer?: {
    mode?: string
    provider?: string
    model?: string
    language?: string
    systemPrompt?: string
  }
  presentation?: {
    showToolBadges?: boolean
    maxTokens?: number
  }
  [key: string]: unknown
}

/** Flattens nested AgentStatusMonitorConfig properties to dot-notation map. */
export function flattenConfig(root: unknown): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  if (!root || typeof root !== 'object') return result
  const obj = root as FlatTarget

  if (obj.triggers && typeof obj.triggers === 'object') {
    if (typeof obj.triggers.mode === 'string') result['triggers.mode'] = obj.triggers.mode
    if (typeof obj.triggers.intervalMinutes === 'number') result['triggers.intervalMinutes'] = obj.triggers.intervalMinutes
    if (typeof obj.triggers.cooldownSeconds === 'number') result['triggers.cooldownSeconds'] = obj.triggers.cooldownSeconds
    if (typeof obj.triggers.stepThreshold === 'number') result['triggers.stepThreshold'] = obj.triggers.stepThreshold
    if (typeof obj.triggers.longToolThresholdSeconds === 'number') result['triggers.longToolThresholdSeconds'] = obj.triggers.longToolThresholdSeconds
  }

  if (obj.summarizer && typeof obj.summarizer === 'object') {
    if (typeof obj.summarizer.mode === 'string') result['summarizer.mode'] = obj.summarizer.mode
    if (typeof obj.summarizer.provider === 'string') result['summarizer.provider'] = obj.summarizer.provider
    if (typeof obj.summarizer.model === 'string') result['summarizer.model'] = obj.summarizer.model
    if (typeof obj.summarizer.language === 'string') result['summarizer.language'] = obj.summarizer.language
    if (typeof obj.summarizer.systemPrompt === 'string') result['summarizer.systemPrompt'] = obj.summarizer.systemPrompt
  }

  if (obj.presentation && typeof obj.presentation === 'object') {
    if (typeof obj.presentation.showToolBadges === 'boolean') result['presentation.showToolBadges'] = obj.presentation.showToolBadges
    if (typeof obj.presentation.maxTokens === 'number') result['presentation.maxTokens'] = obj.presentation.maxTokens
  }

  for (const key of [
    'triggers.mode', 'triggers.intervalMinutes', 'triggers.cooldownSeconds', 'triggers.stepThreshold', 'triggers.longToolThresholdSeconds',
    'summarizer.mode', 'summarizer.provider', 'summarizer.model', 'summarizer.language', 'summarizer.systemPrompt',
    'presentation.showToolBadges', 'presentation.maxTokens',
  ]) {
    if (Object.hasOwn(obj, key) && !Object.hasOwn(result, key)) {
      result[key] = obj[key]
    }
  }

  return result
}

/** Translates a nested Host scope into a flattened dot-notation scope. */
export function createAdaptedScope(
  scope: SettingsFormScope<AgentStatusMonitorConfig>,
): SettingsFormScope<Record<string, unknown>> {
  return {
    getSnapshot: (): SettingsFormScopeSnapshot<Record<string, unknown>> => {
      const snap = scope.getSnapshot()
      return {
        status: snap.status,
        value: flattenConfig(snap.value),
        base: flattenConfig(snap.base),
        user: snap.user ? flattenConfig(snap.user) : undefined,
        writable: snap.writable,
        revision: snap.revision,
      }
    },
    subscribe: (listener: () => void) => scope.subscribe(listener),
    mutate: async (ops: readonly SettingsFormPathOp[], expectedRevision?: number): Promise<boolean> => {
      const translatedOps: SettingsFormPathOp[] = ops.map((op) => {
        const path = op.path.flatMap(seg => seg.split('.'))
        if (op.op === 'set') {
          return { op: 'set', path, value: op.value }
        } else {
          return { op: 'unset', path }
        }
      })
      return await scope.mutate(translatedOps, expectedRevision)
    },
  }
}

function setDeep(target: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let curr = target
  for (let i = 0; i < path.length - 1; i += 1) {
    const key = path[i]
    if (key === undefined) continue
    const next = curr[key]
    if (!next || typeof next !== 'object') {
      const created: Record<string, unknown> = {}
      curr[key] = created
      curr = created
    } else {
      curr = next as Record<string, unknown>
    }
  }
  const lastKey = path[path.length - 1]
  if (lastKey !== undefined) {
    curr[lastKey] = value
  }
}

function unsetDeep(target: Record<string, unknown>, path: readonly string[]): void {
  let curr = target
  for (let i = 0; i < path.length - 1; i += 1) {
    const key = path[i]
    if (key === undefined) return
    const next = curr[key]
    if (!next || typeof next !== 'object') return
    curr = next as Record<string, unknown>
  }
  const lastKey = path[path.length - 1]
  if (lastKey !== undefined) {
    Reflect.deleteProperty(curr, lastKey)
  }
}

/** Creates an in-memory mock settings scope with sensible defaults. */
export function createMockScope(
  initial?: Partial<AgentStatusMonitorConfig>,
): SettingsFormScope<AgentStatusMonitorConfig> {
  let revision = 1
  const base: AgentStatusMonitorConfig = {
    triggers: {
      mode: 'on_demand',
      intervalMinutes: 5,
      cooldownSeconds: 200,
      stepThreshold: 30,
      longToolThresholdSeconds: 90,
    },
    summarizer: {
      mode: 'inherit',
      provider: '',
      model: '',
      language: 'ru',
      systemPrompt: DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
    },
    presentation: {
      showToolBadges: true,
      maxTokens: 300,
    },
  }

  const user: Record<string, unknown> = initial ? structuredClone(initial) : {}
  const current: AgentStatusMonitorConfig = {
    triggers: { ...base.triggers, ...initial?.triggers },
    summarizer: { ...base.summarizer, ...initial?.summarizer },
    presentation: { ...base.presentation, ...initial?.presentation },
  }

  const listeners = new Set<() => void>()

  return {
    getSnapshot: () => ({
      status: 'ready',
      value: current,
      base,
      user,
      writable: true,
      revision,
    }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    mutate: (ops, expectedRevision) => {
      if (expectedRevision !== undefined && expectedRevision !== revision) return Promise.resolve(false)
      revision += 1
      for (const op of ops) {
        if (op.op === 'set') {
          setDeep(user, op.path, op.value)
          setDeep(current as unknown as Record<string, unknown>, op.path, op.value)
        } else {
          unsetDeep(user, op.path)
          let baseVal: unknown = base
          for (const seg of op.path) {
            if (baseVal && typeof baseVal === 'object') {
              baseVal = (baseVal as Record<string, unknown>)[seg]
            } else {
              baseVal = undefined
            }
          }
          if (baseVal !== undefined) {
            setDeep(current as unknown as Record<string, unknown>, op.path, baseVal)
          } else {
            unsetDeep(current as unknown as Record<string, unknown>, op.path)
          }
        }
      }
      for (const listener of listeners) listener()
      return Promise.resolve(true)
    },
  }
}

/** Controls staged configuration drafts over the agent-status-monitor settings scope. */
export class StatusMonitorSettingsController {
  private readonly form: SettingsFormModel<Record<string, unknown>>
  private readonly store: SnapshotStore<StatusMonitorSettingsCardState>

  constructor(scope?: SettingsFormScope<AgentStatusMonitorConfig>) {
    const rawScope = scope ?? createMockScope()
    const adaptedScope = createAdaptedScope(rawScope)
    this.form = new SettingsFormModel(adaptedScope, createFieldSpecs())
    this.store = this.form.bind(() => this.projection())
  }

  private projection(): StatusMonitorSettingsCardState {
    return {
      ...this.form.shell(),
      'triggers.mode': this.form.field('triggers.mode'),
      'triggers.intervalMinutes': this.form.field('triggers.intervalMinutes'),
      'triggers.cooldownSeconds': this.form.field('triggers.cooldownSeconds'),
      'triggers.stepThreshold': this.form.field('triggers.stepThreshold'),
      'triggers.longToolThresholdSeconds': this.form.field('triggers.longToolThresholdSeconds'),
      'summarizer.mode': this.form.field('summarizer.mode'),
      'summarizer.provider': this.form.field('summarizer.provider'),
      'summarizer.model': this.form.field('summarizer.model'),
      'summarizer.language': this.form.field('summarizer.language'),
      'summarizer.systemPrompt': this.form.field('summarizer.systemPrompt'),
      'presentation.showToolBadges': this.form.field('presentation.showToolBadges'),
      'presentation.maxTokens': this.form.field('presentation.maxTokens'),
    }
  }

  private modelCandidatesList: RegisteredModelCandidate[] = []

  /** Register available DSH models discovered at runtime. */
  setModelCandidates(candidates: RegisteredModelCandidate[]): void {
    this.modelCandidatesList = [...candidates]
  }

  /** Read current available models list. */
  getModelCandidates(): readonly RegisteredModelCandidate[] {
    return this.modelCandidatesList
  }

  /** Current snapshot of the form and its fields. */
  getSnapshot(): StatusMonitorSettingsCardState {
    return this.store.getSnapshot()
  }

  /** Injected face containing the state hook and form actions. */
  inject(): StatusMonitorSettingsCardFace {
    return {
      hooks: { statusMonitorSettings: this.store },
      resetSystemPrompt: () => { this.resetSystemPrompt() },
      modelCandidates: this.modelCandidatesList,
      ...this.form.actions(),
    }
  }

  /** Reset system prompt field to its default value. */
  resetSystemPrompt(): void {
    this.edit('summarizer.systemPrompt', DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
  }

  /** Stage draft text for a settings field. */
  edit(field: string, text: string): void {
    this.form.actions().edit(field, text)
  }

  /** Reset a field to its inherited/base value. */
  resetField(field: string): void {
    this.form.actions().resetField(field)
  }

  /** Save all staged edits to the scope. */
  async save(): Promise<void> {
    await this.form.save()
  }

  /** Discard all staged edits. */
  discard(): void {
    this.form.actions().discard()
  }

  /** Dispose scope subscriptions. */
  dispose(): void {
    this.form.dispose()
  }
}
