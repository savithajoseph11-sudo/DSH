// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type {
  SettingsFormPathOp,
  SettingsFormScope,
  SettingsFormScopeSnapshot,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  AGENT_STATUS_MONITOR_NS,
  createAdaptedScope,
  createMockScope,
  flattenConfig,
  StatusMonitorSettingsController,
  type StatusMonitorSettingsCardFace,
} from '../src/client/settings-controller.ts'
import { StatusMonitorSettingsCard } from '../src/client/StatusMonitorSettingsCard.tsx'
import {
  apply,
  en,
  inject,
  NS,
  ru,
  settingsEn,
  settingsRu,
  StatusMonitorArtwork,
  StatusMonitorIcon,
  StatusTriggerPill,
} from '../src/client/index.ts'
import {
  DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
  type AgentStatusMonitorConfig,
} from '../src/types.ts'

afterEach(cleanup)

interface TestScope<T> {
  scope: SettingsFormScope<T>
  mutate: ReturnType<typeof vi.fn<SettingsFormScope<T>['mutate']>>
  publish: (next: Partial<SettingsFormScopeSnapshot<T>>) => void
}

function createTestScope(initial?: Partial<AgentStatusMonitorConfig>): TestScope<AgentStatusMonitorConfig> {
  let snapshot: SettingsFormScopeSnapshot<AgentStatusMonitorConfig> = {
    status: 'ready',
    writable: true,
    value: {
      triggers: {
        mode: 'auto',
        intervalMinutes: 5,
        cooldownSeconds: 90,
        stepThreshold: 8,
        longToolThresholdSeconds: 90,
        ...initial?.triggers,
      },
      summarizer: {
        mode: 'inherit',
        provider: '',
        model: '',
        language: 'auto',
        systemPrompt: DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
        ...initial?.summarizer,
      },
      presentation: {
        showToolBadges: true,
        maxTokens: 150,
        ...initial?.presentation,
      },
    },
    base: {
      triggers: {
        mode: 'auto',
        intervalMinutes: 5,
        cooldownSeconds: 90,
        stepThreshold: 8,
        longToolThresholdSeconds: 90,
      },
      summarizer: {
        mode: 'inherit',
        provider: '',
        model: '',
        language: 'auto',
        systemPrompt: DEFAULT_SUMMARIZER_SYSTEM_PROMPT,
      },
      presentation: {
        showToolBadges: true,
        maxTokens: 150,
      },
    },
    user: initial?.triggers || initial?.summarizer || initial?.presentation ? initial : undefined,
    revision: 1,
  }

  const listeners = new Set<() => void>()
  const mutate = vi.fn<SettingsFormScope<AgentStatusMonitorConfig>['mutate']>(() => Promise.resolve(true))
  const scope: SettingsFormScope<AgentStatusMonitorConfig> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    mutate,
  }

  return {
    scope,
    mutate,
    publish: (next) => {
      snapshot = { ...snapshot, ...next }
      for (const listener of listeners) listener()
    },
  }
}

describe('flattenConfig and createAdaptedScope', () => {
  it('correctly flattens nested configuration properties', () => {
    const config: AgentStatusMonitorConfig = {
      triggers: {
        mode: 'on_demand',
        intervalMinutes: 10,
        cooldownSeconds: 120,
        stepThreshold: 12,
        longToolThresholdSeconds: 60,
      },
      summarizer: {
        mode: 'custom',
        provider: 'deepseek',
        model: 'deepseek-chat',
        language: 'ru',
        systemPrompt: 'custom prompt',
      },
      presentation: {
        showToolBadges: false,
        maxTokens: 250,
      },
    }

    const flat = flattenConfig(config)
    expect(flat['triggers.mode']).toBe('on_demand')
    expect(flat['triggers.intervalMinutes']).toBe(10)
    expect(flat['triggers.cooldownSeconds']).toBe(120)
    expect(flat['triggers.stepThreshold']).toBe(12)
    expect(flat['triggers.longToolThresholdSeconds']).toBe(60)
    expect(flat['summarizer.mode']).toBe('custom')
    expect(flat['summarizer.provider']).toBe('deepseek')
    expect(flat['summarizer.model']).toBe('deepseek-chat')
    expect(flat['summarizer.language']).toBe('ru')
    expect(flat['summarizer.systemPrompt']).toBe('custom prompt')
    expect(flat['presentation.showToolBadges']).toBe(false)
    expect(flat['presentation.maxTokens']).toBe(250)
  })

  it('translates dot-notation paths on mutate', async () => {
    const testScope = createTestScope()
    const adapted = createAdaptedScope(testScope.scope)

    const ops: SettingsFormPathOp[] = [
      { op: 'set', path: ['triggers.intervalMinutes'], value: 15 },
      { op: 'unset', path: ['presentation.showToolBadges'] },
    ]

    await adapted.mutate(ops, 1)

    expect(testScope.mutate).toHaveBeenCalledWith([
      { op: 'set', path: ['triggers', 'intervalMinutes'], value: 15 },
      { op: 'unset', path: ['presentation', 'showToolBadges'] },
    ], 1)
  })
})

describe('StatusMonitorSettingsController', () => {
  it('initializes with default values and clean shell state', () => {
    const controller = new StatusMonitorSettingsController()
    const state = controller.getSnapshot()

    expect(state.available).toBe(true)
    expect(state.writable).toBe(true)
    expect(state.dirty).toBe(false)
    expect(state.invalid).toBe(false)
    expect(state.saving).toBe(false)
    expect(state.failed).toBe(false)

    expect(state['triggers.mode'].text).toBe('on_demand')
    expect(state['triggers.mode'].overridden).toBe(false)
    expect(state['triggers.mode'].invalid).toBe(false)

    expect(state['triggers.intervalMinutes'].text).toBe('5')
    expect(state['triggers.intervalMinutes'].overridden).toBe(false)
    expect(state['triggers.intervalMinutes'].invalid).toBe(false)

    expect(state['triggers.cooldownSeconds'].text).toBe('200')
    expect(state['triggers.stepThreshold'].text).toBe('30')
    expect(state['triggers.longToolThresholdSeconds'].text).toBe('90')

    expect(state['summarizer.mode'].text).toBe('inherit')
    expect(state['summarizer.provider'].text).toBe('')
    expect(state['summarizer.model'].text).toBe('')
    expect(state['summarizer.language'].text).toBe('ru')
    expect(state['summarizer.language'].overridden).toBe(false)
    expect(state['summarizer.language'].invalid).toBe(false)

    expect(state['summarizer.systemPrompt'].text).toBe(DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
    expect(state['summarizer.systemPrompt'].overridden).toBe(false)
    expect(state['summarizer.systemPrompt'].invalid).toBe(false)

    expect(state['presentation.showToolBadges'].text).toBe('true')
    expect(state['presentation.maxTokens'].text).toBe('300')
  })

  it('validates triggers.mode (auto / on_demand)', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.mode', 'on_demand')
    expect(controller.getSnapshot()['triggers.mode'].text).toBe('on_demand')
    expect(controller.getSnapshot()['triggers.mode'].invalid).toBe(false)
    expect(controller.getSnapshot()['triggers.mode'].overridden).toBe(true)

    controller.edit('triggers.mode', 'auto')
    expect(controller.getSnapshot()['triggers.mode'].text).toBe('auto')
    expect(controller.getSnapshot()['triggers.mode'].invalid).toBe(false)

    controller.edit('triggers.mode', 'invalid-mode')
    expect(controller.getSnapshot()['triggers.mode'].invalid).toBe(true)
  })

  it('validates triggers.intervalMinutes bounds (1..30)', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.intervalMinutes', '15')
    let state = controller.getSnapshot()
    expect(state['triggers.intervalMinutes'].text).toBe('15')
    expect(state['triggers.intervalMinutes'].invalid).toBe(false)
    expect(state['triggers.intervalMinutes'].overridden).toBe(true)
    expect(state.dirty).toBe(true)
    expect(state.invalid).toBe(false)

    // Below minimum (0)
    controller.edit('triggers.intervalMinutes', '0')
    state = controller.getSnapshot()
    expect(state['triggers.intervalMinutes'].invalid).toBe(true)
    expect(state.invalid).toBe(true)

    // Above maximum (31)
    controller.edit('triggers.intervalMinutes', '31')
    state = controller.getSnapshot()
    expect(state['triggers.intervalMinutes'].invalid).toBe(true)
    expect(state.invalid).toBe(true)

    // Non-numeric
    controller.edit('triggers.intervalMinutes', 'abc')
    state = controller.getSnapshot()
    expect(state['triggers.intervalMinutes'].invalid).toBe(true)
    expect(state.invalid).toBe(true)
  })

  it('validates triggers.cooldownSeconds bounds (30..600)', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.cooldownSeconds', '29')
    expect(controller.getSnapshot()['triggers.cooldownSeconds'].invalid).toBe(true)

    controller.edit('triggers.cooldownSeconds', '601')
    expect(controller.getSnapshot()['triggers.cooldownSeconds'].invalid).toBe(true)

    controller.edit('triggers.cooldownSeconds', '120')
    expect(controller.getSnapshot()['triggers.cooldownSeconds'].invalid).toBe(false)
  })

  it('validates triggers.stepThreshold bounds (3..50)', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.stepThreshold', '2')
    expect(controller.getSnapshot()['triggers.stepThreshold'].invalid).toBe(true)

    controller.edit('triggers.stepThreshold', '51')
    expect(controller.getSnapshot()['triggers.stepThreshold'].invalid).toBe(true)

    controller.edit('triggers.stepThreshold', '10')
    expect(controller.getSnapshot()['triggers.stepThreshold'].invalid).toBe(false)
  })

  it('validates triggers.longToolThresholdSeconds bounds (15..600)', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.longToolThresholdSeconds', '14')
    expect(controller.getSnapshot()['triggers.longToolThresholdSeconds'].invalid).toBe(true)

    controller.edit('triggers.longToolThresholdSeconds', '601')
    expect(controller.getSnapshot()['triggers.longToolThresholdSeconds'].invalid).toBe(true)

    controller.edit('triggers.longToolThresholdSeconds', '45')
    expect(controller.getSnapshot()['triggers.longToolThresholdSeconds'].invalid).toBe(false)
  })

  it('validates summarizer mode, provider, and model', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('summarizer.mode', 'custom')
    expect(controller.getSnapshot()['summarizer.mode'].text).toBe('custom')
    expect(controller.getSnapshot()['summarizer.mode'].invalid).toBe(false)

    controller.edit('summarizer.mode', 'invalid-mode')
    expect(controller.getSnapshot()['summarizer.mode'].invalid).toBe(true)

    controller.edit('summarizer.provider', 'anthropic')
    expect(controller.getSnapshot()['summarizer.provider'].text).toBe('anthropic')
    expect(controller.getSnapshot()['summarizer.provider'].invalid).toBe(false)

    controller.edit('summarizer.model', 'claude-3-5-sonnet')
    expect(controller.getSnapshot()['summarizer.model'].text).toBe('claude-3-5-sonnet')
    expect(controller.getSnapshot()['summarizer.model'].invalid).toBe(false)
  })

  it('validates summarizer.language (auto / ru / en / zh)', () => {
    const controller = new StatusMonitorSettingsController()

    for (const lang of ['ru', 'en', 'zh', 'auto'] as const) {
      controller.edit('summarizer.language', lang)
      expect(controller.getSnapshot()['summarizer.language'].text).toBe(lang)
      expect(controller.getSnapshot()['summarizer.language'].invalid).toBe(false)
    }

    controller.edit('summarizer.language', 'es')
    expect(controller.getSnapshot()['summarizer.language'].invalid).toBe(true)
  })

  it('validates summarizer.systemPrompt and resetSystemPrompt', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('summarizer.systemPrompt', 'Custom instructions for agent monitoring')
    let state = controller.getSnapshot()
    expect(state['summarizer.systemPrompt'].text).toBe('Custom instructions for agent monitoring')
    expect(state['summarizer.systemPrompt'].invalid).toBe(false)
    expect(state['summarizer.systemPrompt'].overridden).toBe(true)
    expect(state.dirty).toBe(true)

    // Reset via resetSystemPrompt()
    controller.resetSystemPrompt()
    state = controller.getSnapshot()
    expect(state['summarizer.systemPrompt'].text).toBe(DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
    expect(state['summarizer.systemPrompt'].invalid).toBe(false)
  })

  it('validates presentation fields', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('presentation.showToolBadges', 'false')
    expect(controller.getSnapshot()['presentation.showToolBadges'].text).toBe('false')
    expect(controller.getSnapshot()['presentation.showToolBadges'].invalid).toBe(false)

    controller.edit('presentation.maxTokens', '49')
    expect(controller.getSnapshot()['presentation.maxTokens'].invalid).toBe(true)

    controller.edit('presentation.maxTokens', '2001')
    expect(controller.getSnapshot()['presentation.maxTokens'].invalid).toBe(true)

    controller.edit('presentation.maxTokens', '200')
    expect(controller.getSnapshot()['presentation.maxTokens'].text).toBe('200')
    expect(controller.getSnapshot()['presentation.maxTokens'].invalid).toBe(false)
  })

  it('resets a modified field to base value', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.intervalMinutes', '10')
    expect(controller.getSnapshot()['triggers.intervalMinutes'].text).toBe('10')

    controller.resetField('triggers.intervalMinutes')
    expect(controller.getSnapshot()['triggers.intervalMinutes'].text).toBe('5')
  })

  it('discards all staged edits', () => {
    const controller = new StatusMonitorSettingsController()

    controller.edit('triggers.intervalMinutes', '10')
    controller.edit('summarizer.mode', 'custom')
    controller.edit('presentation.maxTokens', '500')
    expect(controller.getSnapshot().dirty).toBe(true)

    controller.discard()
    const state = controller.getSnapshot()
    expect(state.dirty).toBe(false)
    expect(state['triggers.intervalMinutes'].text).toBe('5')
    expect(state['summarizer.mode'].text).toBe('inherit')
    expect(state['presentation.maxTokens'].text).toBe('300')
  })

  it('saves staged edits to the underlying scope', async () => {
    const testScope = createTestScope()
    const controller = new StatusMonitorSettingsController(testScope.scope)

    controller.edit('triggers.mode', 'on_demand')
    controller.edit('triggers.intervalMinutes', '15')
    controller.edit('summarizer.mode', 'custom')
    controller.edit('summarizer.provider', 'deepseek')
    controller.edit('summarizer.language', 'ru')
    controller.edit('summarizer.systemPrompt', 'custom prompt')

    await controller.save()

    expect(testScope.mutate).toHaveBeenCalledTimes(1)
    const callOps = testScope.mutate.mock.calls[0]![0]
    expect(callOps).toEqual([
      { op: 'set', path: ['triggers', 'mode'], value: 'on_demand' },
      { op: 'set', path: ['triggers', 'intervalMinutes'], value: 15 },
      { op: 'set', path: ['summarizer', 'mode'], value: 'custom' },
      { op: 'set', path: ['summarizer', 'provider'], value: 'deepseek' },
      { op: 'set', path: ['summarizer', 'language'], value: 'ru' },
      { op: 'set', path: ['summarizer', 'systemPrompt'], value: 'custom prompt' },
    ])

    // Drafts cleared after save
    expect(controller.getSnapshot().dirty).toBe(false)
  })

  it('refuses save when form contains invalid fields', async () => {
    const testScope = createTestScope()
    const controller = new StatusMonitorSettingsController(testScope.scope)

    controller.edit('triggers.intervalMinutes', '999') // Invalid
    await controller.save()

    expect(testScope.mutate).not.toHaveBeenCalled()
    expect(controller.getSnapshot().dirty).toBe(true)
    expect(controller.getSnapshot().invalid).toBe(true)
  })

  it('sets failed flag when scope mutation is rejected', async () => {
    const testScope = createTestScope()
    testScope.mutate.mockResolvedValueOnce(false)
    const controller = new StatusMonitorSettingsController(testScope.scope)

    controller.edit('triggers.intervalMinutes', '10')
    await controller.save()

    expect(controller.getSnapshot().failed).toBe(true)
    expect(controller.getSnapshot().dirty).toBe(true)
  })
})

describe('StatusMonitorSettingsCard Component', () => {
  it('renders short description when view is summary', () => {
    render(<StatusMonitorSettingsCard view="summary" />)
    expect(screen.getByText(settingsEn.description)).toBeTruthy()
  })

  it('renders full settings form with three categorized sections', () => {
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} />)

    expect(screen.getByTestId('section-triggers')).toBeTruthy()
    expect(screen.getByTestId('section-summarizer')).toBeTruthy()
    expect(screen.getByTestId('section-presentation')).toBeTruthy()

    expect(screen.getByText(settingsEn['section.triggers'])).toBeTruthy()
    expect(screen.getByText(settingsEn['section.summarizer'])).toBeTruthy()
    expect(screen.getByText(settingsEn['section.presentation'])).toBeTruthy()

    // Mode segmented control exists
    expect(screen.getByRole('tablist', { name: settingsEn['triggers.mode.label'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['triggers.mode.auto'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['triggers.mode.on_demand'] })).toBeTruthy()

    // Form inputs exist with initial values
    const intervalInput = screen.getByLabelText(settingsEn['triggers.intervalMinutes.label']) as HTMLInputElement
    expect(intervalInput.value).toBe('5')

    const cooldownInput = screen.getByLabelText(settingsEn['triggers.cooldownSeconds.label']) as HTMLInputElement
    expect(cooldownInput.value).toBe('200')

    const stepInput = screen.getByLabelText(settingsEn['triggers.stepThreshold.label']) as HTMLInputElement
    expect(stepInput.value).toBe('30')

    const maxTokensInput = screen.getByLabelText(settingsEn['presentation.maxTokens.label']) as HTMLInputElement
    expect(maxTokensInput.value).toBe('300')

    // Provider and model fields disabled in inherit mode
    const providerInput = screen.getByLabelText(settingsEn['summarizer.provider.label']) as HTMLInputElement
    const modelInput = screen.getByLabelText(settingsEn['summarizer.model.label']) as HTMLInputElement
    expect(providerInput.disabled).toBe(true)
    expect(modelInput.disabled).toBe(true)

    // Language selector segmented control exists
    expect(screen.getByRole('tablist', { name: settingsEn['summarizer.language.label'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['summarizer.language.auto'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['summarizer.language.ru'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['summarizer.language.en'] })).toBeTruthy()
    expect(screen.getByRole('tab', { name: settingsEn['summarizer.language.zh'] })).toBeTruthy()

    // System prompt textarea and reset button exist
    const promptTextarea = screen.getByLabelText(settingsEn['summarizer.systemPrompt.label']) as HTMLTextAreaElement
    expect(promptTextarea.value).toBe(DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
    expect(screen.getByRole('button', { name: settingsEn['summarizer.systemPrompt.reset'] })).toBeTruthy()
  })

  it('enables provider and model fields when summarizer mode is custom', () => {
    const controller = new StatusMonitorSettingsController()
    controller.edit('summarizer.mode', 'custom')
    render(<StatusMonitorSettingsCard controller={controller} />)

    const providerInput = screen.getByLabelText(settingsEn['summarizer.provider.label']) as HTMLInputElement
    const modelInput = screen.getByLabelText(settingsEn['summarizer.model.label']) as HTMLInputElement
    expect(providerInput.disabled).toBe(false)
    expect(modelInput.disabled).toBe(false)
  })

  it('renders searchable model catalog picker when candidates are provided in custom mode', () => {
    const controller = new StatusMonitorSettingsController()
    controller.edit('summarizer.mode', 'custom')
    controller.setModelCandidates([
      { provider: 'omnilocal', providerName: 'OmniLocal', model: 'gemini-3.8-flash-tiered-pooled', modelName: 'Gemini 3.8 Flash' },
      { provider: 'deepseek', providerName: 'DeepSeek', model: 'deepseek-chat', modelName: 'DeepSeek V3' },
    ])

    render(<StatusMonitorSettingsCard controller={controller} />)

    const picker = screen.getByTestId('model-catalog-picker')
    expect(picker).toBeTruthy()

    // Both candidates visible initially
    expect(screen.getByText('Gemini 3.8 Flash')).toBeTruthy()
    expect(screen.getByText('DeepSeek V3')).toBeTruthy()

    // Search filtering
    const searchInput = screen.getByLabelText(settingsEn['summarizer.modelPicker.search']) as HTMLInputElement
    fireEvent.change(searchInput, { target: { value: 'gemini' } })

    expect(screen.getByText('Gemini 3.8 Flash')).toBeTruthy()
    expect(screen.queryByText('DeepSeek V3')).toBeNull()

    // Click candidate selects it
    fireEvent.click(screen.getByText('Gemini 3.8 Flash'))
    expect(controller.getSnapshot()['summarizer.provider'].text).toBe('omnilocal')
    expect(controller.getSnapshot()['summarizer.model'].text).toBe('gemini-3.8-flash-tiered-pooled')
  })

  it('allows editing fields and stages changes', () => {
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} />)

    const intervalInput = screen.getByLabelText(settingsEn['triggers.intervalMinutes.label']) as HTMLInputElement
    fireEvent.change(intervalInput, { target: { value: '12' } })

    expect(controller.getSnapshot()['triggers.intervalMinutes'].text).toBe('12')
    expect(controller.getSnapshot().dirty).toBe(true)
  })

  it('allows editing mode, language, and system prompt through UI', () => {
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} />)

    // 1. Mode selection
    const autoTab = screen.getByRole('tab', { name: settingsEn['triggers.mode.auto'] })
    fireEvent.click(autoTab)
    expect(controller.getSnapshot()['triggers.mode'].text).toBe('auto')
    expect(controller.getSnapshot().dirty).toBe(true)

    // 2. Language selection
    const zhTab = screen.getByRole('tab', { name: settingsEn['summarizer.language.zh'] })
    fireEvent.click(zhTab)
    expect(controller.getSnapshot()['summarizer.language'].text).toBe('zh')

    // 3. System prompt editing
    const promptTextarea = screen.getByLabelText(settingsEn['summarizer.systemPrompt.label']) as HTMLTextAreaElement
    fireEvent.change(promptTextarea, { target: { value: 'Custom prompt from UI test' } })
    expect(controller.getSnapshot()['summarizer.systemPrompt'].text).toBe('Custom prompt from UI test')

    // 4. Reset to default button
    const resetBtn = screen.getByTestId('reset-system-prompt')
    fireEvent.click(resetBtn)
    expect(controller.getSnapshot()['summarizer.systemPrompt'].text).toBe(DEFAULT_SUMMARIZER_SYSTEM_PROMPT)
  })

  it('supports localized Russian text', () => {
    const t = (key: keyof typeof settingsRu) => settingsRu[key]
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} t={t} />)

    expect(screen.getByText(settingsRu['section.triggers'])).toBeTruthy()
    expect(screen.getByText(settingsRu['section.summarizer'])).toBeTruthy()
    expect(screen.getByText(settingsRu['section.presentation'])).toBeTruthy()
    expect(screen.getByLabelText(settingsRu['triggers.intervalMinutes.label'])).toBeTruthy()
    expect(screen.getByRole('tablist', { name: settingsRu['triggers.mode.label'] })).toBeTruthy()
    expect(screen.getByRole('tablist', { name: settingsRu['summarizer.language.label'] })).toBeTruthy()
    expect(screen.getByLabelText(settingsRu['summarizer.systemPrompt.label'])).toBeTruthy()
  })
})

describe('StatusTriggerPill Component', () => {
  it('renders with default English label and tooltip', () => {
    render(<StatusTriggerPill />)
    const button = screen.getByRole('button', { name: en['dock.status'] })
    expect(button).toBeTruthy()
    expect(button.getAttribute('title')).toBe(en['dock.triggerTooltip'])
    expect(button.getAttribute('data-composer-stat')).toBe('agent-status-trigger')
  })

  it('renders localized Russian text', () => {
    const t = (key: keyof typeof ru) => ru[key]
    render(<StatusTriggerPill t={t} />)
    const button = screen.getByRole('button', { name: ru['dock.status'] })
    expect(button).toBeTruthy()
    expect(button.getAttribute('title')).toBe(ru['dock.triggerTooltip'])
  })

  it('invokes triggerStatus callback on click', async () => {
    const triggerStatus = vi.fn().mockResolvedValue(null)
    render(<StatusTriggerPill triggerStatus={triggerStatus} />)

    const button = screen.getByRole('button', { name: en['dock.status'] })
    fireEvent.click(button)

    expect(triggerStatus).toHaveBeenCalledTimes(1)
  })

  it('displays loading state and disables interaction', async () => {
    let resolveTrigger: () => void = () => {}
    const triggerPromise = new Promise<void>((resolve) => {
      resolveTrigger = resolve
    })
    const triggerStatus = vi.fn().mockReturnValue(triggerPromise)

    render(<StatusTriggerPill triggerStatus={triggerStatus} />)

    const button = screen.getByRole('button', { name: en['dock.status'] })
    fireEvent.click(button)

    // Button should now show triggering text and be disabled
    expect(screen.getByRole('button', { name: en['dock.triggering'] })).toBeTruthy()
    expect((screen.getByRole('button', { name: en['dock.triggering'] }) as HTMLButtonElement).disabled).toBe(true)

    // Clicking while loading should not trigger another call
    fireEvent.click(screen.getByRole('button', { name: en['dock.triggering'] }))
    expect(triggerStatus).toHaveBeenCalledTimes(1)

    // Resolve trigger
    resolveTrigger()
    await triggerPromise

    // Wait for button to restore
    await vi.waitFor(() => {
      expect(screen.getByRole('button', { name: en['dock.status'] })).toBeTruthy()
    })
  })

  it('respects external loading prop', () => {
    render(<StatusTriggerPill loading={true} />)
    const button = screen.getByRole('button', { name: en['dock.triggering'] })
    expect(button).toBeTruthy()
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('StatusMonitorIcon Component', () => {
  it('renders StatusMonitorIcon svg with custom size and class', () => {
    const { container } = render(<StatusMonitorIcon size={24} className="test-pulse-icon" />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
    expect(svg?.getAttribute('width')).toBe('24')
    expect(svg?.getAttribute('height')).toBe('24')
    expect(svg?.getAttribute('class')).toBe('test-pulse-icon')
    expect(container.querySelector('path')).toBeTruthy()
    expect(container.querySelector('circle')).toBeTruthy()
  })

  it('renders StatusMonitorArtwork with gradient and matching dimensions', () => {
    const { container } = render(<StatusMonitorArtwork size={36} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
    expect(svg?.getAttribute('width')).toBe('36')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 36 36')
    expect(container.querySelector('linearGradient#statusMonGrad')).toBeTruthy()
  })
})

describe('Client Plugin Registration (apply)', () => {
  it('declares expected inject services', () => {
    expect(inject).toEqual(['uiConversation', 'slots', 'locale', 'configForms'])
  })

  it('registers settings.section, plugins.item, settings.plugins.tab, and conversation.composer.dock', async () => {
    const ctx = new Context()
    await ctx.plugin(SlotRegistry).await()
    const locale = new LocaleRuntime(ctx)
    locale.setLocale('en')
    ctx.provide('locale', locale)

    const slots = ctx.get('slots') as SlotRegistry
    slots.register({
      name: 'root',
      children: {
        'settings.section': { kind: 'list', scope: 'root' },
        'plugins.item': { kind: 'list', scope: 'root' },
        'settings.plugins.tab': { kind: 'list', scope: 'root' },
        'conversation.chat.node': { kind: 'keyed', scope: 'session' },
        'conversation.composer.dock': { kind: 'list', scope: 'session' },
      },
    } as never, () => null)

    ctx.provide('uiConversation', {
      events: {
        register: vi.fn(),
      },
    } as never)

    const executeMock = vi.fn().mockResolvedValue({ ok: true })
    ctx.provide('remote', {
      commands: {
        execute: executeMock,
      },
    } as never)

    const mockScope = createMockScope()
    let activeDisposer: (() => void) | undefined

    ctx.provide('configForms', {
      get: (ns: string) => {
        expect(ns).toBe(AGENT_STATUS_MONITOR_NS)
        return mockScope
      },
      whileServed: (_namespaces: string[], register: (served: Set<string>) => (() => void) | undefined) => {
        const res = register(new Set([AGENT_STATUS_MONITOR_NS]))
        activeDisposer = res ?? undefined
        return () => {
          if (activeDisposer) activeDisposer()
        }
      },
    } as never)

    await ctx.plugin({ inject, apply }).await()

    // 1. settings.section registration
    const sectionEntries = slots.entries('settings.section')
    expect(sectionEntries).toHaveLength(1)
    const section = sectionEntries[0]!
    expect(section.options).toMatchObject({
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
    })
    expect(resolveSlotLabel(section.options.label)).toBe('Agent Status')
    const sectionFace = (section.inject as () => Pick<StatusMonitorSettingsCardFace, 'hooks'> & { icon?: unknown })()
    expect(Object.keys(sectionFace.hooks)).toEqual(['statusMonitorSettings'])
    expect(typeof sectionFace.icon).toBe('function')

    // 2. plugins.item registration
    const pluginEntries = slots.entries('plugins.item')
    expect(pluginEntries).toHaveLength(1)
    const plugin = pluginEntries[0]!
    expect(plugin.options).toMatchObject({
      id: AGENT_STATUS_MONITOR_NS,
      order: 35,
    })
    expect(resolveSlotLabel(plugin.options.label)).toBe('Agent Status Monitor')
    const pluginFace = (plugin.inject as () => Pick<StatusMonitorSettingsCardFace, 'hooks'> & { icon?: unknown })()
    expect(Object.keys(pluginFace.hooks)).toEqual(['statusMonitorSettings'])
    expect(typeof pluginFace.icon).toBe('function')

    // 3. settings.plugins.tab registration
    const tabEntries = slots.entries('settings.plugins.tab')
    expect(tabEntries).toHaveLength(1)
    const tab = tabEntries[0]!
    expect(tab.options).toMatchObject({
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
    })
    expect(tab.component).toBe(StatusMonitorSettingsCard)
    expect(resolveSlotLabel(tab.options.label)).toBe('Agent Status Monitor')
    const tabFace = (tab.inject as () => Pick<StatusMonitorSettingsCardFace, 'hooks'> & { icon?: unknown })()
    expect(Object.keys(tabFace.hooks)).toEqual(['statusMonitorSettings'])
    expect(typeof tabFace.icon).toBe('function')

    // 4. conversation.composer.dock registration
    const dockEntries = slots.entries('conversation.composer.dock')
    expect(dockEntries).toHaveLength(1)
    const dock = dockEntries[0]!
    expect(dock.options).toMatchObject({
      id: 'agent-status-trigger',
      order: 10,
    })
    expect(dock.locale).toBe(NS)
    expect(dock.component).toBe(StatusTriggerPill)

    // 5. inject(sessionId) invokes remote.commands.execute
    const dockFace = (dock.inject as (sessionId: string) => { triggerStatus: () => Promise<string | null> })('test-session-42')
    expect(typeof dockFace.triggerStatus).toBe('function')

    // Successful execution
    const resSuccess = await dockFace.triggerStatus()
    expect(resSuccess).toBeNull()
    expect(executeMock).toHaveBeenCalledWith('test-session-42', '/status', [])

    // Failure execution
    executeMock.mockResolvedValueOnce({
      ok: false,
      error: { message: 'Agent busy', code: 'BUSY' },
    })
    const resFail = await dockFace.triggerStatus()
    expect(resFail).toBe('Agent busy (BUSY)')

    // When withdrawn
    if (activeDisposer) activeDisposer()
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('plugins.item')).toHaveLength(0)
    expect(slots.entries('settings.plugins.tab')).toHaveLength(0)
  })
})
