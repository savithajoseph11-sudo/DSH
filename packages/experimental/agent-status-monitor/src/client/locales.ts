/** Agent status monitor card and settings locale dictionaries. */
import type { SettingsFormLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-ui-slots'

/** Dictionary namespace owned by the chat status card. */
export const NS = 'agentStatusCard'

/** Dictionary namespace owned by the settings card. */
export const SETTINGS_NS = 'settings.agentStatusMonitor'

/** Simplified Chinese dictionary (key-set source of truth). */
export const zh = {
  'card.title': '智能体状态',
  'trigger.timer': '定时器',
  'trigger.long_tool': '长耗时工具',
  'trigger.step_threshold': '连续步骤',
  'trigger.milestone': '里程碑',
  'trigger.manual': '手动触发',
  'section.accomplished': '已完成',
  'section.inProgress': '正在进行',
  'section.activeOperation': '当前操作',
  'section.toolsUsed': '工具调用',
  'activeOp.running': '运行中 {duration}',
  'metrics.steps': '步骤: {count}',
  'metrics.todos': '任务: {completed}/{total}',
  'metrics.toolsCount': '工具: {count}',
  'toggle.expand': '展开详情',
  'toggle.collapse': '收起详情',
  'meta.info': '卡片信息',
  'meta.cardId': '卡片 ID: {id}',
  'meta.trigger': '触发原因: {reason}',
  'meta.turn': '轮次: {turn}',
  'meta.step': '步骤: {step}',
  'meta.elapsed': '耗时: {elapsed}',
  'meta.tokens': 'Token: {tokens}',
  'dock.status': '状态',
  'dock.triggerTooltip': '检查活动状态 (/status)',
  'dock.triggering': '生成中…',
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
  'trigger.manual': 'Manual',
  'section.accomplished': 'Accomplished',
  'section.inProgress': 'In Progress',
  'section.activeOperation': 'Active Operation',
  'section.toolsUsed': 'Tools Used',
  'activeOp.running': 'Running {duration}',
  'metrics.steps': 'Steps: {count}',
  'metrics.todos': 'Tasks: {completed}/{total}',
  'metrics.toolsCount': 'Tools: {count}',
  'toggle.expand': 'Show details',
  'toggle.collapse': 'Hide details',
  'meta.info': 'Card info',
  'meta.cardId': 'Card ID: {id}',
  'meta.trigger': 'Trigger: {reason}',
  'meta.turn': 'Turn: {turn}',
  'meta.step': 'Step: {step}',
  'meta.elapsed': 'Elapsed: {elapsed}',
  'meta.tokens': 'Tokens: {tokens}',
  'dock.status': 'Status',
  'dock.triggerTooltip': 'Check status (/status)',
  'dock.triggering': 'Generating…',
}

/** Russian dictionary. */
export const ru: Record<StatusCardKey, string> = {
  'card.title': 'Статус агента',
  'trigger.timer': 'Таймер',
  'trigger.long_tool': 'Длительный инструмент',
  'trigger.step_threshold': 'Серия шагов',
  'trigger.milestone': 'Веха',
  'trigger.manual': 'Вручную',
  'section.accomplished': 'Сделано',
  'section.inProgress': 'Выполняется сейчас',
  'section.activeOperation': 'Активная операция',
  'section.toolsUsed': 'Использованные инструменты',
  'activeOp.running': 'Выполняется {duration}',
  'metrics.steps': 'Шагов: {count}',
  'metrics.todos': 'Задачи: {completed}/{total}',
  'metrics.toolsCount': 'Инструменты: {count}',
  'toggle.expand': 'Развернуть детали',
  'toggle.collapse': 'Свернуть детали',
  'meta.info': 'Информация о карточке',
  'meta.cardId': 'ID карточки: {id}',
  'meta.trigger': 'Триггер: {reason}',
  'meta.turn': 'Раунд: {turn}',
  'meta.step': 'Шаг: {step}',
  'meta.elapsed': 'Время: {elapsed}',
  'meta.tokens': 'Токены: {tokens}',
  'dock.status': 'Статус',
  'dock.triggerTooltip': 'Статус активности (/status)',
  'dock.triggering': 'Создание…',
}

/** Settings Simplified Chinese dictionary. */
export const settingsZh = {
  title: '智能体状态监控',
  nav: '智能体状态',
  description: '智能体运行状态监控、看门狗触发器与活动进度追踪设置。',
  unavailable: '该插件当前未加载，暂时无法配置。',
  readOnly: '本部署的设置为只读。',
  save: '保存',
  saving: '保存中…',
  saveFailed: '本部署没有接受这些值，已保留供你修改。',
  overridden: '已覆盖',
  reset: '恢复默认',
  invalidNumber: '请填写有效数字；留空表示使用默认值。',

  'section.triggers': '触发器',
  'section.summarizer': '总结设置',
  'section.presentation': '展示设置',

  'triggers.mode.label': '触发模式',
  'triggers.mode.hint': '根据触发器自动生成状态卡片，或通过 /status 命令按需生成',
  'triggers.mode.auto': '自动',
  'triggers.mode.on_demand': '按需',
  'triggers.intervalMinutes.label': '检查间隔（分钟）',
  'triggers.intervalMinutes.hint': '看门狗定时器周期性检查间隔（1–30 分钟）',
  'triggers.cooldownSeconds.label': '冷却时间（秒）',
  'triggers.cooldownSeconds.hint': '两次状态卡片之间的最小冷却时间（30–600 秒）',
  'triggers.stepThreshold.label': '步数阈值',
  'triggers.stepThreshold.hint': '连续执行步数达到此阈值时触发状态卡片（3–50 步）',
  'triggers.longToolThresholdSeconds.label': '长耗时工具阈值（秒）',
  'triggers.longToolThresholdSeconds.hint': '单次工具执行超过此阈值时触发状态卡片（15–600 秒）',

  'summarizer.mode.label': '总结模式',
  'summarizer.mode.hint': '选择继承当前会话的模型路由还是指定自定义模型',
  'summarizer.mode.inherit': '继承会话模型',
  'summarizer.mode.custom': '自定义模型',
  'summarizer.provider.label': '提供商',
  'summarizer.provider.hint': '自定义模式下的模型提供商标识（例如 deepseek）',
  'summarizer.model.label': '模型',
  'summarizer.model.hint': '自定义模式下的模型标识（例如 deepseek-chat）',
  'summarizer.modelPicker.label': '从已注册模型快速选择',
  'summarizer.modelPicker.search': '搜索模型或提供商…',
  'summarizer.modelPicker.noMatches': '未找到匹配的模型',
  'summarizer.language.label': '总结语言',
  'summarizer.language.hint': '状态总结生成的语言，或跟随对话自动选择',
  'summarizer.language.auto': '自动',
  'summarizer.language.ru': '俄语',
  'summarizer.language.en': '英语',
  'summarizer.language.zh': '中文',
  'summarizer.systemPrompt.label': '系统提示词',
  'summarizer.systemPrompt.hint': '总结 LLM 的自定义系统提示词（必须输出指定 JSON 结构）',
  'summarizer.systemPrompt.reset': '恢复默认',

  'presentation.showToolBadges.label': '显示工具徽标',
  'presentation.showToolBadges.hint': '在状态卡片中展示调用的工具徽标与计数',
  'presentation.maxTokens.label': '最大生成 Token 数',
  'presentation.maxTokens.hint': '总结生成的最大 Token 限制（50–2000，默认 150）',
}

/** Keys of the settings dictionary. */
export type StatusMonitorSettingsKey = keyof typeof settingsZh

/** Settings English dictionary. */
export const settingsEn: Record<StatusMonitorSettingsKey, string> = {
  title: 'Agent Status Monitor',
  nav: 'Agent Status',
  description: 'Out-of-band agent status monitoring, watchdog triggers, and progress tracking.',
  unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
  readOnly: 'This deployment stores settings read-only.',
  save: 'Save',
  saving: 'Saving…',
  saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
  overridden: 'Overridden',
  reset: 'Reset to default',
  invalidNumber: 'Enter a valid number, or leave blank to use the default.',

  'section.triggers': 'Triggers',
  'section.summarizer': 'Summarizer',
  'section.presentation': 'Presentation',

  'triggers.mode.label': 'Activation mode',
  'triggers.mode.hint': 'Trigger status cards automatically or on-demand via /status',
  'triggers.mode.auto': 'Automatic',
  'triggers.mode.on_demand': 'On Demand',
  'triggers.intervalMinutes.label': 'Monitor interval (minutes)',
  'triggers.intervalMinutes.hint': 'Watchdog periodic check interval (1–30 min)',
  'triggers.cooldownSeconds.label': 'Cooldown (seconds)',
  'triggers.cooldownSeconds.hint': 'Minimum cooldown between status cards (30–600 sec)',
  'triggers.stepThreshold.label': 'Step threshold',
  'triggers.stepThreshold.hint': 'Trigger status card after continuous steps (3–50)',
  'triggers.longToolThresholdSeconds.label': 'Long tool threshold (seconds)',
  'triggers.longToolThresholdSeconds.hint': 'Trigger status card when a tool execution exceeds this duration (15–600 sec)',

  'summarizer.mode.label': 'Summarizer mode',
  'summarizer.mode.hint': 'Inherit model routing from the active session or specify custom model',
  'summarizer.mode.inherit': 'Inherit session model',
  'summarizer.mode.custom': 'Custom model',
  'summarizer.provider.label': 'LLM provider',
  'summarizer.provider.hint': 'Provider ID for custom mode (e.g. deepseek)',
  'summarizer.model.label': 'LLM model',
  'summarizer.model.hint': 'Model ID for custom mode (e.g. deepseek-chat)',
  'summarizer.modelPicker.label': 'Quick select from registered models',
  'summarizer.modelPicker.search': 'Search models or providers…',
  'summarizer.modelPicker.noMatches': 'No matching models found',
  'summarizer.language.label': 'Summary language',
  'summarizer.language.hint': 'Language for generated summaries, or auto to match conversation',
  'summarizer.language.auto': 'Auto',
  'summarizer.language.ru': 'Russian',
  'summarizer.language.en': 'English',
  'summarizer.language.zh': 'Chinese',
  'summarizer.systemPrompt.label': 'System prompt',
  'summarizer.systemPrompt.hint': 'Custom system prompt for the summarizer LLM (must output raw JSON schema)',
  'summarizer.systemPrompt.reset': 'Reset to default',

  'presentation.showToolBadges.label': 'Show tool badges',
  'presentation.showToolBadges.hint': 'Display invoked tool badges and counts in status cards',
  'presentation.maxTokens.label': 'Max tokens',
  'presentation.maxTokens.hint': 'Maximum summary output tokens (50–2000, default 150)',
}

/** Settings Russian dictionary. */
export const settingsRu: Record<StatusMonitorSettingsKey, string> = {
  title: 'Монитор статуса агента',
  nav: 'Статус агента',
  description: 'Фоновый мониторинг статуса агента, триггеры активности и отслеживание прогресса.',
  unavailable: 'Этот плагин не загружен, поэтому его нельзя настроить сейчас.',
  readOnly: 'В этой установке настройки доступны только для чтения.',
  save: 'Сохранить',
  saving: 'Сохранение…',
  saveFailed: 'Сервер отклонил эти значения; они сохранены в черновике для исправления.',
  overridden: 'Переопределено',
  reset: 'Сбросить',
  invalidNumber: 'Введите корректное число или оставьте пустым для значения по умолчанию.',

  'section.triggers': 'Триггеры',
  'section.summarizer': 'Суммаризация',
  'section.presentation': 'Отображение',

  'triggers.mode.label': 'Режим активации',
  'triggers.mode.hint': 'Автоматическая генерация по триггерам или по запросу через /status',
  'triggers.mode.auto': 'Авто',
  'triggers.mode.on_demand': 'По запросу',
  'triggers.intervalMinutes.label': 'Интервал мониторинга (минуты)',
  'triggers.intervalMinutes.hint': 'Периодичность проверки таймера watchdog (1–30 мин)',
  'triggers.cooldownSeconds.label': 'Период охлаждения (секунды)',
  'triggers.cooldownSeconds.hint': 'Минимальная пауза между карточками статуса (30–600 сек)',
  'triggers.stepThreshold.label': 'Порог шагов',
  'triggers.stepThreshold.hint': 'Количество непрерывных шагов агента до срабатывания (3–50)',
  'triggers.longToolThresholdSeconds.label': 'Порог долгого инструмента (секунды)',
  'triggers.longToolThresholdSeconds.hint': 'Время выполнения инструмента для срабатывания (15–600 сек)',

  'summarizer.mode.label': 'Режим суммаризации',
  'summarizer.mode.hint': 'Наследовать модель из активной сессии или использовать кастомную',
  'summarizer.mode.inherit': 'Наследовать из сессии',
  'summarizer.mode.custom': 'Пользовательская модель',
  'summarizer.provider.label': 'LLM провайдер',
  'summarizer.provider.hint': 'Идентификатор провайдера для кастомного режима (напр. deepseek)',
  'summarizer.model.label': 'LLM модель',
  'summarizer.model.hint': 'Идентификатор модели для кастомного режима (напр. deepseek-chat)',
  'summarizer.modelPicker.label': 'Быстрый выбор из зарегистрированных моделей',
  'summarizer.modelPicker.search': 'Поиск модели или провайдера…',
  'summarizer.modelPicker.noMatches': 'Совпадающих моделей не найдено',
  'summarizer.language.label': 'Язык суммаризации',
  'summarizer.language.hint': 'Язык создаваемых карточек статуса или автовыбор по языку беседы',
  'summarizer.language.auto': 'Авто',
  'summarizer.language.ru': 'Русский',
  'summarizer.language.en': 'Английский',
  'summarizer.language.zh': 'Китайский',
  'summarizer.systemPrompt.label': 'Системный промпт',
  'summarizer.systemPrompt.hint': 'Пользовательский системный промпт для LLM (строго JSON)',
  'summarizer.systemPrompt.reset': 'Сбросить по умолчанию',

  'presentation.showToolBadges.label': 'Показывать бейджи инструментов',
  'presentation.showToolBadges.hint': 'Отображать метки вызванных инструментов и счетчики вызовов в карточке',
  'presentation.maxTokens.label': 'Максимум токенов',
  'presentation.maxTokens.hint': 'Лимит длины ответа суммаризатора (50–2000, по умолчанию 150)',
}

/** Form chrome copy extracted from dictionary. */
export function settingsFormLabels(t: (key: StatusMonitorSettingsKey) => string): SettingsFormLabels {
  return {
    unavailable: t('unavailable'),
    readOnly: t('readOnly'),
    saveFailed: t('saveFailed'),
    save: t('save'),
    saving: t('saving'),
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Agent status monitor card copy. */
    agentStatusCard: StatusCardKey
    /** Agent status monitor settings copy. */
    'settings.agentStatusMonitor': StatusMonitorSettingsKey
  }
}
