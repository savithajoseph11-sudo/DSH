/** Conversation node definition for agent activity status cards. */
import type {
  ConversationNodeDefinition,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ChatConversationViewNode, ChatNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { StatusCardPayload } from '../types.ts'

export type StatusCardState = StatusCardPayload
export type StatusCardChatData = StatusCardPayload

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** Agent activity status card node. */
    'agent-status-card': StatusCardChatData
  }
}

export const statusCardDefinition: ConversationNodeDefinition<StatusCardState> = {
  kind: 'agent-status-card',
  target: 'chat',
  match: (event) => {
    if (event.type === 'agent/status-card') {
      const payload = event.data
      return { id: String(payload.cardId || event.seq), role: 'start' }
    }
    return null
  },
  start: (_context, match) => {
    return match.event.data as StatusCardPayload
  },
  update: context => context.state,
  buildViewNode: (context): ChatConversationViewNode | null => {
    const start = context.start ?? context.matches[0]
    const data = context.state ?? (start?.event.data as StatusCardPayload | undefined)
    if (data === undefined || start === undefined) return null
    return {
      key: context.key,
      kind: 'agent-status-card',
      id: context.id,
      target: 'chat',
      anchorSeq: start.event.seq,
      location: start.location,
      visibility: 'visible',
      data,
    } satisfies ChatNode<'agent-status-card'>
  },
}
