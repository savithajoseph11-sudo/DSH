/** Browser plugin for agent status monitor conversation node and chat card. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import { StatusCardView } from './StatusCardView.tsx'
import { en, NS, ru, zh } from './locales.ts'
import { statusCardDefinition } from './status-card-node.ts'

export * from './locales.ts'
export * from './status-card-node.ts'
export * from './StatusCardView.tsx'

/** Required services for Definition, keyed renderer, and copy. */
export const inject = ['uiConversation', 'slots', 'locale']

/** Register the status card definition, dictionary, and keyed Chat renderer. */
export function apply(ctx: ClientContext): void {
  ctx.uiConversation.events.register(statusCardDefinition)

  ctx.effect(() => {
    const disposeBuiltin = ctx.locale.register(NS, { zh, en })
    const disposeRu = ctx.locale.register(NS, 'ru', ru)
    return () => {
      disposeBuiltin()
      disposeRu()
    }
  }, 'agent-status-monitor: dictionaries')

  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
    name: 'conversation.chat.node',
    key: 'agent-status-card',
    locale: NS,
  }, StatusCardView))
}
