/** Browser plugin for agent status monitor conversation node, chat card, and settings pages. */
import { createElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { StatusCardView } from './StatusCardView.tsx'
import { StatusMonitorArtwork, StatusMonitorIcon } from './StatusMonitorIcon.tsx'
import { StatusMonitorSettingsCard } from './StatusMonitorSettingsCard.tsx'
import { StatusTriggerPill } from './StatusTriggerPill.tsx'
import {
  en,
  NS,
  ru,
  SETTINGS_NS,
  settingsEn,
  settingsRu,
  settingsZh,
  zh,
} from './locales.ts'
import {
  AGENT_STATUS_MONITOR_NS,
  type RegisteredModelCandidate,
  StatusMonitorSettingsController,
} from './settings-controller.ts'
import { statusCardDefinition } from './status-card-node.ts'

export * from './locales.ts'
export * from './status-card-node.ts'
export * from './StatusCardView.tsx'
export * from './settings-controller.ts'
export * from './StatusMonitorSettingsCard.tsx'
export * from './StatusTriggerPill.tsx'
export * from './StatusMonitorIcon.tsx'

/** Required services for Definition, keyed renderer, copy, and settings forms. */
export const inject = ['uiConversation', 'slots', 'locale', 'configForms']

/** Register the status card node, dictionaries, Chat renderer, and settings pages. */
export function apply(ctx: ClientContext): void {
  ctx.uiConversation.events.register(statusCardDefinition)

  ctx.effect(() => {
    const disposeCardBuiltin = ctx.locale.register(NS, { zh, en })
    const disposeCardRu = ctx.locale.register(NS, 'ru', ru)
    const disposeSettingsBuiltin = ctx.locale.register(SETTINGS_NS, { zh: settingsZh, en: settingsEn })
    const disposeSettingsRu = ctx.locale.register(SETTINGS_NS, 'ru', settingsRu)
    return () => {
      disposeCardBuiltin()
      disposeCardRu()
      disposeSettingsBuiltin()
      disposeSettingsRu()
    }
  }, 'agent-status-monitor: dictionaries')

  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: 'agent-status-card',
    locale: NS,
  }, StatusCardView))

  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'agent-status-trigger',
    order: 10,
    locale: NS,
    inject: (sessionId: string) => ({
      triggerStatus: async () => {
        const remote = (ctx as unknown as {
          remote?: {
            commands?: {
              execute?: (id: string, cmd: string, args: unknown[]) => Promise<{
                ok: boolean
                error?: { message: string; code: string }
              }>
            }
          }
        }).remote
        if (remote?.commands?.execute) {
          const res = await remote.commands.execute(sessionId, '/status', [])
          if (!res.ok) return `${res.error?.message} (${res.error?.code})`
          return null
        }
        return null
      },
    }),
  }, StatusTriggerPill))

  const t = ctx.locale.bind(SETTINGS_NS)
  const card = new StatusMonitorSettingsController(ctx.configForms.get(AGENT_STATUS_MONITOR_NS))
  ctx.effect(() => () => { card.dispose() }, 'agent-status-monitor: form subscription')

  const remote = (ctx as unknown as {
    remote?: {
      session?: {
        modelCatalog?: () => Promise<{
          ok: boolean
          value: { groups: { id: string; name: string; models: { id: string; name: string }[] }[] }
        }>
      }
    }
  }).remote
  if (remote?.session?.modelCatalog) {
    void remote.session.modelCatalog().then((res) => {
      if (res && res.ok && res.value?.groups) {
        const candidates: RegisteredModelCandidate[] = []
        for (const g of res.value.groups) {
          for (const m of g.models) {
            candidates.push({
              provider: g.id,
              providerName: g.name,
              model: m.id,
              modelName: m.name,
            })
          }
        }
        card.setModelCandidates(candidates)
      }
    }).catch(() => {})
  }

  ctx.effect(() => ctx.configForms.whileServed([AGENT_STATUS_MONITOR_NS], () => {
    const offSection = ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section',
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
      label: () => t('nav'),
      locale: SETTINGS_NS,
      inject: () => ({
        ...card.inject(),
        icon: () => createElement(StatusMonitorIcon, { size: 16 }),
      }),
    }, StatusMonitorSettingsCard))

    const offPlugin = ctx.slots.inject('plugins.item', () => ctx.slots.register({
      name: 'plugins.item',
      id: AGENT_STATUS_MONITOR_NS,
      order: 35,
      label: () => t('title'),
      locale: SETTINGS_NS,
      inject: () => ({
        ...card.inject(),
        icon: () => createElement(StatusMonitorArtwork, { size: 36 }),
      }),
    }, StatusMonitorSettingsCard))

    const offTab = ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
      name: 'settings.plugins.tab',
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
      label: () => t('title'),
      locale: SETTINGS_NS,
      inject: () => ({
        ...card.inject(),
        icon: () => createElement(StatusMonitorIcon, { size: 16 }),
      }),
    }, StatusMonitorSettingsCard))

    return () => {
      offSection()
      offPlugin()
      offTab()
    }
  }), 'agent-status-monitor: settings pages')
}
