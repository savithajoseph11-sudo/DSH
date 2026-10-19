// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import type { ConversationNodeContext, ConversationStartMatch } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import {
  buildMetaTooltip,
  formatDuration,
  formatTokenUsage,
  parseActiveOperation,
  StatusCardView,
} from '../src/client/StatusCardView.tsx'
import {
  statusCardDefinition,
  type StatusCardState,
} from '../src/client/status-card-node.ts'
import { en, NS, ru, zh } from '../src/client/locales.ts'
import { apply, inject } from '../src/client/index.ts'
import type { StatusCardPayload } from '../src/types.ts'

afterEach(cleanup)

const samplePayload: StatusCardPayload = {
  cardId: 'card-12345',
  turn: 2,
  step: 5,
  createdAt: 1700000000000,
  elapsedSeconds: 125,
  triggerReason: 'timer',
  summary: {
    accomplished: [
      'Scanned workspace structure',
      'Configured test environment',
    ],
    inProgress: 'Running comprehensive test suite',
  },
  activeOperation: 'bash: pnpm test',
  metrics: {
    stepsCompleted: 5,
    toolsUsed: {
      bash: 3,
      read: 4,
    },
    todoProgress: {
      completed: 2,
      total: 5,
    },
  },
}

describe('statusCardDefinition', () => {
  it('matches only agent/status-card events with start role', () => {
    const event = {
      type: 'agent/status-card',
      seq: 10,
      time: 1000,
      data: samplePayload,
    } as unknown as SessionEvent<'agent/status-card'>

    const match = statusCardDefinition.match(event)
    expect(match).toEqual({ id: 'card-12345', role: 'start' })

    const nonMatchingEvent = {
      type: 'tools/call',
      seq: 11,
      time: 1001,
      data: {},
    } as unknown as SessionEvent

    expect(statusCardDefinition.match(nonMatchingEvent)).toBeNull()
  })

  it('falls back to event.seq when cardId is missing in payload', () => {
    const event = {
      type: 'agent/status-card',
      seq: 42,
      time: 1000,
      data: { ...samplePayload, cardId: '' },
    } as unknown as SessionEvent<'agent/status-card'>

    const match = statusCardDefinition.match(event)
    expect(match).toEqual({ id: '42', role: 'start' })
  })

  it('stores payload in start and returns unchanged state in update', () => {
    const event = {
      type: 'agent/status-card',
      seq: 10,
      time: 1000,
      data: samplePayload,
    } as unknown as SessionEvent<'agent/status-card'>

    const match: ConversationStartMatch = {
      id: samplePayload.cardId,
      role: 'start',
      event,
      location: { kind: 'session' },
    }

    const state = statusCardDefinition.start({} as never, match)
    expect(state).toEqual(samplePayload)

    const updated = statusCardDefinition.update({ state } as never, match)
    expect(updated).toEqual(samplePayload)
  })

  it('builds ChatConversationViewNode with kind agent-status-card and visible visibility', () => {
    const event = {
      type: 'agent/status-card',
      seq: 12,
      time: 1000,
      data: samplePayload,
    } as unknown as SessionEvent<'agent/status-card'>

    const context: Partial<ConversationNodeContext<StatusCardState>> = {
      key: 'agent-status-card:card-12345',
      id: 'card-12345',
      state: samplePayload,
      matches: [],
      start: {
        id: samplePayload.cardId,
        role: 'start',
        event,
        location: { kind: 'session' },
      },
    }

    const node = statusCardDefinition.buildViewNode(context as ConversationNodeContext<StatusCardState>)
    expect(node).not.toBeNull()
    expect(node?.kind).toBe('agent-status-card')
    expect(node?.visibility).toBe('visible')
    expect(node?.target).toBe('chat')
    expect(node?.anchorSeq).toBe(12)
    expect(node?.data).toEqual(samplePayload)
  })

  it('returns null if state or start is missing in context', () => {
    const nodeNoState = statusCardDefinition.buildViewNode({
      key: 'k', id: 'i', matches: [],
    } as unknown as ConversationNodeContext<StatusCardState>)
    expect(nodeNoState).toBeNull()
  })
})

describe('StatusCardView component', () => {
  function renderCard(payload: StatusCardPayload = samplePayload, localeDict: Record<string, string> = en) {
    const t = (key: string, params?: Record<string, string | number>) => {
      let str = localeDict[key] ?? key
      if (params) {
        const paramMap = new Map<string, string | number>(Object.entries(params))
        str = str.replace(/{([a-zA-Z0-9_-]+)}/g, (_match: string, k: string) => {
          const val = paramMap.get(k)
          return val !== undefined ? String(val) : ''
        })
      }
      return str
    }

    const props: ComponentProps<typeof StatusCardView> = {
      node: {
        key: `card:${payload.cardId}`,
        id: payload.cardId,
        kind: 'agent-status-card',
        target: 'chat',
        anchorSeq: 10,
        location: { kind: 'session' },
        visibility: 'visible',
        data: payload,
      },
      t,
    }

    return render(<StatusCardView {...props} />)
  }

  it('renders header with clock, title, elapsed time, and trigger reason in English', () => {
    renderCard()

    expect(screen.getByText('Agent Status')).toBeTruthy()
    expect(screen.getByText('2m 05s')).toBeTruthy()
    expect(screen.getByText('Timer')).toBeTruthy()
  })

  it('renders correctly with Russian locale', () => {
    renderCard(samplePayload, ru)

    expect(screen.getByText('Статус агента')).toBeTruthy()
    expect(screen.getByText('Таймер')).toBeTruthy()
    expect(screen.getByText('Сделано')).toBeTruthy()
    expect(screen.getByText('Выполняется сейчас')).toBeTruthy()
    expect(screen.getByText('Активная операция:')).toBeTruthy()
  })

  it('renders accomplished and in-progress sections', () => {
    renderCard()

    expect(screen.getByText('Accomplished')).toBeTruthy()
    expect(screen.getByText('Scanned workspace structure')).toBeTruthy()
    expect(screen.getByText('Configured test environment')).toBeTruthy()

    expect(screen.getByText('In Progress')).toBeTruthy()
    expect(screen.getByText('Running comprehensive test suite')).toBeTruthy()
  })

  it('renders activeOperation with tool name, input summary, and running duration', () => {
    renderCard()

    const activeOp = screen.getByTestId('active-operation')
    expect(activeOp).toBeTruthy()
    expect(within(activeOp).getByText('bash')).toBeTruthy()
    expect(within(activeOp).getByText('pnpm test')).toBeTruthy()
    expect(within(activeOp).getByText('Running 2m 05s')).toBeTruthy()
  })

  it('renders metrics bar with collapsible tool badges, todo progress, and meta trigger', () => {
    renderCard()

    const collapsibleTools = screen.getByTestId('collapsible-tools')
    expect(collapsibleTools).toBeTruthy()

    const toolsToggle = screen.getByTestId('tools-toggle')
    expect(toolsToggle).toBeTruthy()
    expect(toolsToggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByText('Tools: 7')).toBeTruthy()

    // Tools badges are collapsed by default
    expect(screen.queryByTestId('tool-badges')).toBeNull()

    // Expand tools badges
    fireEvent.click(toolsToggle)
    expect(toolsToggle.getAttribute('aria-expanded')).toBe('true')

    const toolBadges = screen.getByTestId('tool-badges')
    expect(toolBadges).toBeTruthy()
    expect(within(toolBadges).getByText('bash')).toBeTruthy()
    expect(within(toolBadges).getByText('3')).toBeTruthy()
    expect(within(toolBadges).getByText('read')).toBeTruthy()
    expect(within(toolBadges).getByText('4')).toBeTruthy()

    // Collapse tools badges again
    fireEvent.click(toolsToggle)
    expect(screen.queryByTestId('tool-badges')).toBeNull()

    const todoProgress = screen.getByTestId('todo-progress')
    expect(todoProgress).toBeTruthy()
    expect(screen.getByText('Tasks: 2/5')).toBeTruthy()
    expect(screen.getByText('40%')).toBeTruthy()

    const stepsBadge = screen.getByTestId('steps-badge')
    expect(stepsBadge).toBeTruthy()
    expect(screen.getByText('Steps: 5')).toBeTruthy()

    const metaTrigger = screen.getByTestId('meta-trigger')
    expect(metaTrigger).toBeTruthy()
    expect(metaTrigger.getAttribute('aria-label')).toBe('Card info')
  })

  it('supports collapsing and expanding via the toggle button', () => {
    const { container } = renderCard()

    const card = container.querySelector('[data-agent-status-card="card-12345"]')!
    expect(card.getAttribute('data-expanded')).toBe('true')
    expect(screen.getByText('Scanned workspace structure')).toBeTruthy()

    const toggleBtn = screen.getByRole('button', { name: 'Hide details' })
    fireEvent.click(toggleBtn)

    expect(card.getAttribute('data-expanded')).toBe('false')
    expect(screen.queryByText('Scanned workspace structure')).toBeNull()

    // Shows collapsed preview with in-progress text and accessible button semantics
    const preview = screen.getByTestId('collapsed-preview')
    expect(preview).toBeTruthy()
    expect(preview.getAttribute('role')).toBe('button')
    expect(preview.getAttribute('tabindex')).toBe('0')
    expect(preview.textContent).toContain('Running comprehensive test suite')

    // Click preview to re-expand
    fireEvent.click(preview)
    expect(card.getAttribute('data-expanded')).toBe('true')
    expect(screen.getByText('Scanned workspace structure')).toBeTruthy()

    // Collapse again and re-expand via Enter key
    fireEvent.click(toggleBtn)
    expect(card.getAttribute('data-expanded')).toBe('false')
    const previewAfterCollapse = screen.getByTestId('collapsed-preview')
    fireEvent.keyDown(previewAfterCollapse, { key: 'Enter' })
    expect(card.getAttribute('data-expanded')).toBe('true')

    // Collapse again and re-expand via Space key
    fireEvent.click(toggleBtn)
    expect(card.getAttribute('data-expanded')).toBe('false')
    const previewAfterCollapse2 = screen.getByTestId('collapsed-preview')
    fireEvent.keyDown(previewAfterCollapse2, { key: ' ' })
    expect(card.getAttribute('data-expanded')).toBe('true')
  })
})

describe('Helpers', () => {
  it('formatDuration formats seconds appropriately', () => {
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(60)).toBe('1m 00s')
    expect(formatDuration(125)).toBe('2m 05s')
    expect(formatDuration(3665)).toBe('61m 05s')
  })

  it('parseActiveOperation splits tool and input correctly', () => {
    expect(parseActiveOperation('bash: git status')).toEqual({
      toolName: 'bash',
      inputSummary: 'git status',
    })
    expect(parseActiveOperation('edit')).toEqual({
      toolName: 'edit',
      inputSummary: undefined,
    })
  })

  it('formatTokenUsage formats heuristic and explicit token counts', () => {
    expect(formatTokenUsage()).toBe('Heuristic (0)')
    expect(
      formatTokenUsage({
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
        isHeuristic: true,
      }),
    ).toBe('Heuristic (120)')
    expect(
      formatTokenUsage({
        promptTokens: 100,
        completionTokens: 20,
        totalTokens: 120,
        inputTokens: 100,
        outputTokens: 20,
        isHeuristic: false,
      }),
    ).toBe('120 (100 / 20)')
  })

  it('buildMetaTooltip produces expected multiline metadata text', () => {
    const text = buildMetaTooltip(samplePayload, 'Timer', '2m 05s', (key, p) => {
      if (key === 'meta.cardId') return `Card ID: ${p?.id}`
      if (key === 'meta.trigger') return `Trigger: ${p?.reason}`
      if (key === 'meta.turn') return `Turn: ${p?.turn}`
      if (key === 'meta.step') return `Step: ${p?.step}`
      if (key === 'meta.elapsed') return `Elapsed: ${p?.elapsed}`
      if (key === 'meta.tokens') return `Tokens: ${p?.tokens}`
      return key
    })

    expect(text).toContain('Card ID: card-12345')
    expect(text).toContain('Trigger: Timer')
    expect(text).toContain('Turn: 2')
    expect(text).toContain('Step: 5')
    expect(text).toContain('Elapsed: 2m 05s')
    expect(text).toContain('Tokens: Heuristic (0)')
  })
})

describe('Locales', () => {
  it('has identical keys in zh, en, and ru dictionaries', () => {
    const zhKeys = Object.keys(zh).sort()
    const enKeys = Object.keys(en).sort()
    const ruKeys = Object.keys(ru).sort()

    expect(enKeys).toEqual(zhKeys)
    expect(ruKeys).toEqual(zhKeys)
  })

  it('includes all trigger reasons and section headers', () => {
    expect(en['trigger.timer']).toBe('Timer')
    expect(en['trigger.long_tool']).toBe('Long Tool')
    expect(en['trigger.step_threshold']).toBe('Step Burst')
    expect(en['trigger.milestone']).toBe('Milestone')

    expect(ru['trigger.timer']).toBe('Таймер')
    expect(ru['trigger.long_tool']).toBe('Длительный инструмент')
    expect(ru['trigger.step_threshold']).toBe('Серия шагов')
    expect(ru['trigger.milestone']).toBe('Веха')
  })
})

describe('Client Plugin Registration', () => {
  it('exports required inject services', () => {
    expect(inject).toContain('uiConversation')
    expect(inject).toContain('slots')
    expect(inject).toContain('locale')
  })

  it('registers conversation definition, locales, and slot renderer', () => {
    const registeredEvents: unknown[] = []
    const registeredSlots: { name: string; key: string }[] = []
    const registeredLocales: unknown[] = []

    const mockCtx = {
      uiConversation: {
        events: {
          register: (def: unknown) => { registeredEvents.push(def) },
        },
      },
      locale: {
        register: (ns: string, dicts: unknown) => {
          registeredLocales.push({ ns, dicts })
          return () => {}
        },
        bind: () => ((key: string) => key),
      },
      configForms: {
        get: () => ({
          getSnapshot: () => ({
            status: 'ready' as const,
            value: {},
            base: {},
            user: undefined,
            writable: true,
            revision: 1,
          }),
          subscribe: () => () => {},
          mutate: async () => true,
        }),
        whileServed: () => () => {},
      },
      slots: {
        inject: (_name: string, callback: () => void) => { callback() },
        register: (options: { name: string; key: string }, _component: unknown) => {
          registeredSlots.push(options)
          return () => {}
        },
      },
      effect: (cb: () => void) => { cb() },
    }

    apply(mockCtx as never)

    expect(registeredEvents).toContain(statusCardDefinition)
    interface RegisteredLocaleRecord {
      ns: string
      dicts: unknown
    }
    expect(registeredLocales.some((l: unknown) => (l as RegisteredLocaleRecord).ns === NS)).toBe(true)
    expect(registeredSlots).toContainEqual(expect.objectContaining({
      name: 'conversation.chat.node',
      key: 'agent-status-card',
    }))
  })
})
