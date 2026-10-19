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
  inject,
  settingsEn,
  settingsRu,
} from '../src/client/index.ts'
import type { AgentStatusMonitorConfig } from '../src/types.ts'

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
        intervalMinutes: 5,
        cooldownSeconds: 90,
        stepThreshold: 8,
        longToolThresholdSeconds: 90,
      },
      summarizer: {
        mode: 'inherit',
        provider: '',
        model: '',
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
        intervalMinutes: 10,
        cooldownSeconds: 120,
        stepThreshold: 12,
        longToolThresholdSeconds: 60,
      },
      summarizer: {
        mode: 'custom',
        provider: 'deepseek',
        model: 'deepseek-chat',
      },
      presentation: {
        showToolBadges: false,
        maxTokens: 250,
      },
    }

    const flat = flattenConfig(config)
    expect(flat['triggers.intervalMinutes']).toBe(10)
    expect(flat['triggers.cooldownSeconds']).toBe(120)
    expect(flat['triggers.stepThreshold']).toBe(12)
    expect(flat['triggers.longToolThresholdSeconds']).toBe(60)
    expect(flat['summarizer.mode']).toBe('custom')
    expect(flat['summarizer.provider']).toBe('deepseek')
    expect(flat['summarizer.model']).toBe('deepseek-chat')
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

    expect(state['triggers.intervalMinutes'].text).toBe('5')
    expect(state['triggers.intervalMinutes'].overridden).toBe(false)
    expect(state['triggers.intervalMinutes'].invalid).toBe(false)

    expect(state['triggers.cooldownSeconds'].text).toBe('90')
    expect(state['triggers.stepThreshold'].text).toBe('8')
    expect(state['triggers.longToolThresholdSeconds'].text).toBe('90')

    expect(state['summarizer.mode'].text).toBe('inherit')
    expect(state['summarizer.provider'].text).toBe('')
    expect(state['summarizer.model'].text).toBe('')

    expect(state['presentation.showToolBadges'].text).toBe('true')
    expect(state['presentation.maxTokens'].text).toBe('150')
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
    controller.edit('presentation.maxTokens', '300')
    expect(controller.getSnapshot().dirty).toBe(true)

    controller.discard()
    const state = controller.getSnapshot()
    expect(state.dirty).toBe(false)
    expect(state['triggers.intervalMinutes'].text).toBe('5')
    expect(state['summarizer.mode'].text).toBe('inherit')
    expect(state['presentation.maxTokens'].text).toBe('150')
  })

  it('saves staged edits to the underlying scope', async () => {
    const testScope = createTestScope()
    const controller = new StatusMonitorSettingsController(testScope.scope)

    controller.edit('triggers.intervalMinutes', '15')
    controller.edit('summarizer.mode', 'custom')
    controller.edit('summarizer.provider', 'deepseek')

    await controller.save()

    expect(testScope.mutate).toHaveBeenCalledTimes(1)
    const callOps = testScope.mutate.mock.calls[0]![0]
    expect(callOps).toEqual([
      { op: 'set', path: ['triggers', 'intervalMinutes'], value: 15 },
      { op: 'set', path: ['summarizer', 'mode'], value: 'custom' },
      { op: 'set', path: ['summarizer', 'provider'], value: 'deepseek' },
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

    // Form inputs exist with initial values
    const intervalInput = screen.getByLabelText(settingsEn['triggers.intervalMinutes.label']) as HTMLInputElement
    expect(intervalInput.value).toBe('5')

    const cooldownInput = screen.getByLabelText(settingsEn['triggers.cooldownSeconds.label']) as HTMLInputElement
    expect(cooldownInput.value).toBe('90')

    const stepInput = screen.getByLabelText(settingsEn['triggers.stepThreshold.label']) as HTMLInputElement
    expect(stepInput.value).toBe('8')

    const maxTokensInput = screen.getByLabelText(settingsEn['presentation.maxTokens.label']) as HTMLInputElement
    expect(maxTokensInput.value).toBe('150')

    // Provider and model fields disabled in inherit mode
    const providerInput = screen.getByLabelText(settingsEn['summarizer.provider.label']) as HTMLInputElement
    const modelInput = screen.getByLabelText(settingsEn['summarizer.model.label']) as HTMLInputElement
    expect(providerInput.disabled).toBe(true)
    expect(modelInput.disabled).toBe(true)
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

  it('allows editing fields and stages changes', () => {
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} />)

    const intervalInput = screen.getByLabelText(settingsEn['triggers.intervalMinutes.label']) as HTMLInputElement
    fireEvent.change(intervalInput, { target: { value: '12' } })

    expect(controller.getSnapshot()['triggers.intervalMinutes'].text).toBe('12')
    expect(controller.getSnapshot().dirty).toBe(true)
  })

  it('supports localized Russian text', () => {
    const t = (key: keyof typeof settingsRu) => settingsRu[key]
    const controller = new StatusMonitorSettingsController()
    render(<StatusMonitorSettingsCard controller={controller} t={t} />)

    expect(screen.getByText(settingsRu['section.triggers'])).toBeTruthy()
    expect(screen.getByText(settingsRu['section.summarizer'])).toBeTruthy()
    expect(screen.getByText(settingsRu['section.presentation'])).toBeTruthy()
    expect(screen.getByLabelText(settingsRu['triggers.intervalMinutes.label'])).toBeTruthy()
  })
})

describe('Client Plugin Registration (apply)', () => {
  it('declares expected inject services', () => {
    expect(inject).toEqual(['uiConversation', 'slots', 'locale', 'configForms'])
  })

  it('registers settings.section and plugins.item while served by configForms', async () => {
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
        'conversation.chat.node': { kind: 'keyed', scope: 'session' },
      },
    } as never, () => null)

    ctx.provide('uiConversation', {
      events: {
        register: vi.fn(),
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

    // Both slots should be registered
    const sectionEntries = slots.entries('settings.section')
    expect(sectionEntries).toHaveLength(1)
    const section = sectionEntries[0]!
    expect(section.options).toMatchObject({
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
    })
    expect(resolveSlotLabel(section.options.label)).toBe('Agent Status')
    const sectionFace = (section.inject as () => Pick<StatusMonitorSettingsCardFace, 'hooks'>)()
    expect(Object.keys(sectionFace.hooks)).toEqual(['statusMonitorSettings'])

    const pluginEntries = slots.entries('plugins.item')
    expect(pluginEntries).toHaveLength(1)
    const plugin = pluginEntries[0]!
    expect(plugin.options).toMatchObject({
      id: AGENT_STATUS_MONITOR_NS,
      order: 35,
    })
    expect(resolveSlotLabel(plugin.options.label)).toBe('Agent Status Monitor')
    const pluginFace = (plugin.inject as () => Pick<StatusMonitorSettingsCardFace, 'hooks'>)()
    expect(Object.keys(pluginFace.hooks)).toEqual(['statusMonitorSettings'])

    // When withdrawn
    if (activeDisposer) activeDisposer()
    expect(slots.entries('settings.section')).toHaveLength(0)
    expect(slots.entries('plugins.item')).toHaveLength(0)
  })
})
