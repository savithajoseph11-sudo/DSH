/** React settings card component for Agent Status Monitor. */

import { useState, useSyncExternalStore } from 'react'
import {
  Checkbox,
  SegmentedControl,
  SettingsForm,
  SettingsValueField,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  settingsEn,
  settingsFormLabels,
  type StatusMonitorSettingsKey,
} from './locales.ts'
import {
  StatusMonitorSettingsController,
  type StatusMonitorSettingsCardFace,
  type StatusMonitorSettingsCardState,
} from './settings-controller.ts'
import css from './StatusMonitorSettingsCard.module.css'

/** Props accepted by StatusMonitorSettingsCard. */
export type StatusMonitorSettingsCardProps =
  Partial<PropsRuntime<'plugins.item'>>
  & Partial<PropsRuntime<'settings.section'>>
  & Partial<PropsRuntime<'settings.plugins.tab'>>
  & Partial<PropsLocale<'settings.agentStatusMonitor'>>
  & Partial<InjectFace<StatusMonitorSettingsCardFace>>
  & {
    controller?: StatusMonitorSettingsController | undefined
    resetSystemPrompt?: (() => void) | undefined
  }

/** Fallback dictionary lookup. */
function defaultT(key: StatusMonitorSettingsKey): string {
  return settingsEn[key]
}

/**
 * Settings card for Agent Status Monitor: supports both plugins.item (summary and page)
 * and settings.section (full settings panel layout with categorized sections).
 */
export function StatusMonitorSettingsCard(props: StatusMonitorSettingsCardProps) {
  const t = props.t ?? defaultT

  // If viewed as short summary in Plugins manager
  if (props.view === 'summary') {
    return <>{t('description')}</>
  }

  // Internal controller fallback if mounted outside slot injection
  const [fallbackController] = useState(() => props.controller ?? new StatusMonitorSettingsController())
  const activeController = props.controller ?? fallbackController

  // Read state either from injected React hook or direct controller store
  const hookState = props.useStatusMonitorSettings?.(snapshot => snapshot)
  const storeState = useSyncExternalStore(
    (onStoreChange) => {
      const face = activeController.inject()
      return face.hooks.statusMonitorSettings.subscribe(onStoreChange)
    },
    () => activeController.getSnapshot(),
  )

  const state: StatusMonitorSettingsCardState = hookState ?? storeState
  const isInherit = state['summarizer.mode'].text !== 'custom'
  const [searchQuery, setSearchQuery] = useState('')
  const modelCandidates = props.modelCandidates ?? activeController.getModelCandidates()

  const save = props.save ?? (() => { void activeController.save() })
  const discard = props.discard ?? (() => { activeController.discard() })
  const edit = props.edit ?? ((field: string, text: string) => { activeController.edit(field, text) })
  const resetField = props.resetField ?? ((field: string) => { activeController.resetField(field) })
  const resetSystemPrompt = props.resetSystemPrompt ?? (() => { activeController.resetSystemPrompt() })

  return (
    <SettingsForm
      labels={settingsFormLabels(t)}
      state={state}
      onSave={save}
      onDiscard={discard}
    >
      {/* 1. Triggers Section */}
      <div className={css.section} data-testid="section-triggers">
        <h3 className={css.sectionTitle}>{t('section.triggers')}</h3>

        <div className={css.field}>
          <div className={css.head}>
            <div className={css.labelGroup}>
              <label className={css.label} htmlFor="status-monitor-triggers-mode">
                {t('triggers.mode.label')}
              </label>
            </div>
            {state['triggers.mode'].overridden ? (
              <span className={css.badges}>
                <Tag tone="neutral">{t('overridden')}</Tag>
                <button
                  type="button"
                  className={css.reset}
                  disabled={!state.writable}
                  onClick={() => { resetField('triggers.mode') }}
                >
                  {t('reset')}
                </button>
              </span>
            ) : null}
          </div>
          <SegmentedControl
            id="status-monitor-triggers-mode"
            label={t('triggers.mode.label')}
            disabled={!state.writable}
            value={state['triggers.mode'].text === 'on_demand' ? 'on_demand' : 'auto'}
            options={[
              { value: 'auto', label: t('triggers.mode.auto') },
              { value: 'on_demand', label: t('triggers.mode.on_demand') },
            ]}
            onChange={(val) => { edit('triggers.mode', val) }}
          />
          <p className={css.hint}>{t('triggers.mode.hint')}</p>
        </div>

        <SettingsValueField
          id="status-monitor-interval"
          label={t('triggers.intervalMinutes.label')}
          hint={t('triggers.intervalMinutes.hint')}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          numeric
          disabled={!state.writable}
          {...state['triggers.intervalMinutes']}
          onEdit={(text) => { edit('triggers.intervalMinutes', text) }}
          onReset={() => { resetField('triggers.intervalMinutes') }}
        />

        <SettingsValueField
          id="status-monitor-cooldown"
          label={t('triggers.cooldownSeconds.label')}
          hint={t('triggers.cooldownSeconds.hint')}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          numeric
          disabled={!state.writable}
          {...state['triggers.cooldownSeconds']}
          onEdit={(text) => { edit('triggers.cooldownSeconds', text) }}
          onReset={() => { resetField('triggers.cooldownSeconds') }}
        />

        <SettingsValueField
          id="status-monitor-step-threshold"
          label={t('triggers.stepThreshold.label')}
          hint={t('triggers.stepThreshold.hint')}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          numeric
          disabled={!state.writable}
          {...state['triggers.stepThreshold']}
          onEdit={(text) => { edit('triggers.stepThreshold', text) }}
          onReset={() => { resetField('triggers.stepThreshold') }}
        />

        <SettingsValueField
          id="status-monitor-long-tool"
          label={t('triggers.longToolThresholdSeconds.label')}
          hint={t('triggers.longToolThresholdSeconds.hint')}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          numeric
          disabled={!state.writable}
          {...state['triggers.longToolThresholdSeconds']}
          onEdit={(text) => { edit('triggers.longToolThresholdSeconds', text) }}
          onReset={() => { resetField('triggers.longToolThresholdSeconds') }}
        />
      </div>

      {/* 2. Summarizer Section */}
      <div className={css.section} data-testid="section-summarizer">
        <h3 className={css.sectionTitle}>{t('section.summarizer')}</h3>

        <div className={css.field}>
          <div className={css.head}>
            <div className={css.labelGroup}>
              <label className={css.label} htmlFor="status-monitor-summarizer-mode">
                {t('summarizer.mode.label')}
              </label>
            </div>
            {state['summarizer.mode'].overridden ? (
              <span className={css.badges}>
                <Tag tone="neutral">{t('overridden')}</Tag>
                <button
                  type="button"
                  className={css.reset}
                  disabled={!state.writable}
                  onClick={() => { resetField('summarizer.mode') }}
                >
                  {t('reset')}
                </button>
              </span>
            ) : null}
          </div>
          <SegmentedControl
            id="status-monitor-summarizer-mode"
            label={t('summarizer.mode.label')}
            value={state['summarizer.mode'].text === 'custom' ? 'custom' : 'inherit'}
            options={[
              { value: 'inherit', label: t('summarizer.mode.inherit') },
              { value: 'custom', label: t('summarizer.mode.custom') },
            ]}
            onChange={(val) => { edit('summarizer.mode', val) }}
          />
          <p className={css.hint}>{t('summarizer.mode.hint')}</p>
        </div>

        {!isInherit && modelCandidates && modelCandidates.length > 0 ? (
          <div className={css.modelPicker} data-testid="model-catalog-picker">
            <div className={css.modelPickerHead}>
              <span className={css.modelPickerTitle}>{t('summarizer.modelPicker.label')}</span>
            </div>
            <input
              type="search"
              className={css.searchInput}
              placeholder={t('summarizer.modelPicker.search')}
              aria-label={t('summarizer.modelPicker.search')}
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value) }}
            />
            <div className={css.modelList} role="listbox" aria-label={t('summarizer.modelPicker.label')}>
              {modelCandidates
                .filter((m) => {
                  if (!searchQuery.trim()) return true
                  const q = searchQuery.toLowerCase().trim()
                  return m.model.toLowerCase().includes(q)
                    || m.modelName.toLowerCase().includes(q)
                    || m.provider.toLowerCase().includes(q)
                    || m.providerName.toLowerCase().includes(q)
                })
                .slice(0, 20)
                .map((m) => {
                  const isSelected = state['summarizer.provider'].text === m.provider && state['summarizer.model'].text === m.model
                  return (
                    <button
                      key={`${m.provider}/${m.model}`}
                      type="button"
                      className={`${css.modelItem}${isSelected ? ` ${css.modelItemActive}` : ''}`}
                      onClick={() => {
                        edit('summarizer.provider', m.provider)
                        edit('summarizer.model', m.model)
                      }}
                      role="option"
                      aria-selected={isSelected}
                    >
                      <span className={css.modelItemTitle}>{m.modelName || m.model}</span>
                      <span className={css.modelItemProvider}>{m.providerName || m.provider}</span>
                    </button>
                  )
                })}
              {modelCandidates.filter((m) => {
                if (!searchQuery.trim()) return true
                const q = searchQuery.toLowerCase().trim()
                return m.model.toLowerCase().includes(q)
                  || m.modelName.toLowerCase().includes(q)
                  || m.provider.toLowerCase().includes(q)
                  || m.providerName.toLowerCase().includes(q)
              }).length === 0 ? (
                  <p className={css.noMatches}>{t('summarizer.modelPicker.noMatches')}</p>
                ) : null}
            </div>
          </div>
        ) : null}

        <SettingsValueField
          id="status-monitor-summarizer-provider"
          label={t('summarizer.provider.label')}
          hint={isInherit ? `${t('summarizer.provider.hint')} (${t('summarizer.mode.inherit')})` : t('summarizer.provider.hint')}
          placeholder={isInherit ? t('summarizer.mode.inherit') : ''}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          {...state['summarizer.provider']}
          disabled={!state.writable || isInherit}
          onEdit={(text) => { edit('summarizer.provider', text) }}
          onReset={() => { resetField('summarizer.provider') }}
        />

        <SettingsValueField
          id="status-monitor-summarizer-model"
          label={t('summarizer.model.label')}
          hint={isInherit ? `${t('summarizer.model.hint')} (${t('summarizer.mode.inherit')})` : t('summarizer.model.hint')}
          placeholder={isInherit ? t('summarizer.mode.inherit') : ''}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          {...state['summarizer.model']}
          disabled={!state.writable || isInherit}
          onEdit={(text) => { edit('summarizer.model', text) }}
          onReset={() => { resetField('summarizer.model') }}
        />

        <div className={css.field}>
          <div className={css.head}>
            <div className={css.labelGroup}>
              <label className={css.label} htmlFor="status-monitor-summarizer-language">
                {t('summarizer.language.label')}
              </label>
            </div>
            {state['summarizer.language'].overridden ? (
              <span className={css.badges}>
                <Tag tone="neutral">{t('overridden')}</Tag>
                <button
                  type="button"
                  className={css.reset}
                  disabled={!state.writable}
                  onClick={() => { resetField('summarizer.language') }}
                >
                  {t('reset')}
                </button>
              </span>
            ) : null}
          </div>
          <SegmentedControl
            id="status-monitor-summarizer-language"
            label={t('summarizer.language.label')}
            disabled={!state.writable}
            value={
              state['summarizer.language'].text === 'ru' ||
              state['summarizer.language'].text === 'en' ||
              state['summarizer.language'].text === 'zh'
                ? state['summarizer.language'].text
                : 'auto'
            }
            options={[
              { value: 'auto', label: t('summarizer.language.auto') },
              { value: 'ru', label: t('summarizer.language.ru') },
              { value: 'en', label: t('summarizer.language.en') },
              { value: 'zh', label: t('summarizer.language.zh') },
            ]}
            onChange={(val) => { edit('summarizer.language', val) }}
          />
          <p className={css.hint}>{t('summarizer.language.hint')}</p>
        </div>

        <div className={css.field}>
          <div className={css.head}>
            <div className={css.labelGroup}>
              <label className={css.label} htmlFor="status-monitor-summarizer-system-prompt">
                {t('summarizer.systemPrompt.label')}
              </label>
            </div>
            <span className={css.badges}>
              {state['summarizer.systemPrompt'].overridden ? (
                <Tag tone="neutral">{t('overridden')}</Tag>
              ) : null}
              <button
                type="button"
                data-testid="reset-system-prompt"
                className={css.reset}
                disabled={!state.writable}
                onClick={resetSystemPrompt}
              >
                {t('summarizer.systemPrompt.reset')}
              </button>
            </span>
          </div>
          <textarea
            id="status-monitor-summarizer-system-prompt"
            className={css.textarea}
            value={state['summarizer.systemPrompt'].text}
            disabled={!state.writable}
            rows={8}
            onChange={(e) => { edit('summarizer.systemPrompt', e.target.value) }}
          />
          <p className={css.hint}>{t('summarizer.systemPrompt.hint')}</p>
        </div>
      </div>

      {/* 3. Presentation Section */}
      <div className={css.section} data-testid="section-presentation">
        <h3 className={css.sectionTitle}>{t('section.presentation')}</h3>

        <div className={css.field}>
          <div className={css.head}>
            <div className={css.labelGroup}>
              <Checkbox
                checked={state['presentation.showToolBadges'].text === 'true'}
                disabled={!state.writable}
                label={t('presentation.showToolBadges.label')}
                onChange={(checked) => { edit('presentation.showToolBadges', checked ? 'true' : 'false') }}
              />
            </div>
            {state['presentation.showToolBadges'].overridden ? (
              <span className={css.badges}>
                <Tag tone="neutral">{t('overridden')}</Tag>
                <button
                  type="button"
                  className={css.reset}
                  disabled={!state.writable}
                  onClick={() => { resetField('presentation.showToolBadges') }}
                >
                  {t('reset')}
                </button>
              </span>
            ) : null}
          </div>
          <p className={css.hint}>{t('presentation.showToolBadges.hint')}</p>
        </div>

        <SettingsValueField
          id="status-monitor-max-tokens"
          label={t('presentation.maxTokens.label')}
          hint={t('presentation.maxTokens.hint')}
          overriddenLabel={t('overridden')}
          resetLabel={t('reset')}
          invalidLabel={t('invalidNumber')}
          numeric
          disabled={!state.writable}
          {...state['presentation.maxTokens']}
          onEdit={(text) => { edit('presentation.maxTokens', text) }}
          onReset={() => { resetField('presentation.maxTokens') }}
        />
      </div>
    </SettingsForm>
  )
}
