/** Agent status monitor card locale dictionaries. */
import type {} from '@deepseek-ai/dsh-client-ui-slots'

/** Dictionary namespace owned by this plugin. */
export const NS = 'agentStatusCard'

/** Simplified Chinese dictionary (key-set source of truth). */
export const zh = {
  'card.title': '智能体状态',
  'trigger.timer': '定时器',
  'trigger.long_tool': '长耗时工具',
  'trigger.step_threshold': '连续步骤',
  'trigger.milestone': '里程碑',
  'section.accomplished': '已完成',
  'section.inProgress': '正在进行',
  'section.activeOperation': '当前操作',
  'section.toolsUsed': '工具调用',
  'activeOp.running': '运行中 {duration}',
  'metrics.steps': '步骤: {count}',
  'metrics.todos': '任务: {completed}/{total}',
  'toggle.expand': '展开详情',
  'toggle.collapse': '收起详情',
}

/** Union of this namespace's dictionary keys. */
export type StatusCardKey = keyof typeof zh

/** English dictionary. */
export const en: Record<StatusCardKey, string> = {
  'card.title': 'Agent Status',
  'trigger.timer': 'Timer',
  'trigger.long_tool': 'Long Tool',
  'trigger.step_threshold': 'Step Burst',
  'trigger.milestone': 'Milestone',
  'section.accomplished': 'Accomplished',
  'section.inProgress': 'In Progress',
  'section.activeOperation': 'Active Operation',
  'section.toolsUsed': 'Tools Used',
  'activeOp.running': 'Running {duration}',
  'metrics.steps': 'Steps: {count}',
  'metrics.todos': 'Tasks: {completed}/{total}',
  'toggle.expand': 'Show details',
  'toggle.collapse': 'Hide details',
}

/** Russian dictionary. */
export const ru: Record<StatusCardKey, string> = {
  'card.title': 'Статус агента',
  'trigger.timer': 'Таймер',
  'trigger.long_tool': 'Длительный инструмент',
  'trigger.step_threshold': 'Серия шагов',
  'trigger.milestone': 'Веха',
  'section.accomplished': 'Сделано',
  'section.inProgress': 'Выполняется сейчас',
  'section.activeOperation': 'Активная операция',
  'section.toolsUsed': 'Использованные инструменты',
  'activeOp.running': 'Выполняется {duration}',
  'metrics.steps': 'Шагов: {count}',
  'metrics.todos': 'Задачи: {completed}/{total}',
  'toggle.expand': 'Развернуть детали',
  'toggle.collapse': 'Свернуть детали',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Agent status monitor card copy. */
    agentStatusCard: StatusCardKey
  }
}
