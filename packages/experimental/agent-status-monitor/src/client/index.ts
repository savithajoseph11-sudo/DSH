/** Browser plugin for agent status monitor conversation node, chat card, and settings pages. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { StatusCardView } from './StatusCardView.tsx'
import { StatusMonitorSettingsCard } from './StatusMonitorSettingsCard.tsx'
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
  StatusMonitorSettingsController,
} from './settings-controller.ts'
import { statusCardDefinition } from './status-card-node.ts'

export * from './locales.ts'
export * from './status-card-node.ts'
export * from './StatusCardView.tsx'
export * from './settings-controller.ts'
export * from './StatusMonitorSettingsCard.tsx'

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

  const t = ctx.locale.bind(SETTINGS_NS)
  const card = new StatusMonitorSettingsController(ctx.configForms.get(AGENT_STATUS_MONITOR_NS))
  ctx.effect(() => () => { card.dispose() }, 'agent-status-monitor: form subscription')

  ctx.effect(() => ctx.configForms.whileServed([AGENT_STATUS_MONITOR_NS], () => {
    const offSection = ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section',
      id: AGENT_STATUS_MONITOR_NS,
      order: 25,
      label: () => t('nav'),
      locale: SETTINGS_NS,
      inject: () => card.inject(),
    }, StatusMonitorSettingsCard))

    const offPlugin = ctx.slots.inject('plugins.item', () => ctx.slots.register({
      name: 'plugins.item',
      id: AGENT_STATUS_MONITOR_NS,
      order: 35,
      label: () => t('title'),
      locale: SETTINGS_NS,
      inject: () => card.inject(),
    }, StatusMonitorSettingsCard))

    return () => {
      offSection()
      offPlugin()
    }
  }), 'agent-status-monitor: settings pages')
}
