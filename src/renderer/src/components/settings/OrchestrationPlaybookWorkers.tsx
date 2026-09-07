import type { OrchestrationPlaybookAgent } from '../../../../shared/orchestration-playbook-types'
import { useRef } from 'react'
import { Textarea } from '../ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsBadge, SettingsSwitch, SettingsSubsectionHeader } from './SettingsFormControls'
import type { OrchestrationPlaybookDraft, PlaybookWorker } from './orchestration-playbook-draft'
import { OrchestrationListInput } from './OrchestrationListInput'
import { translate } from '@/i18n/i18n'

const WORKER_DEFAULTS: Record<'claude' | 'grok', PlaybookWorker> = {
  claude: {
    agent: 'claude',
    role: '아키텍처, 계약, 정확성 및 회귀 위험을 검토합니다.',
    required: false,
    access: 'read-only',
    pathRules: [],
    capabilities: ['아키텍처', '계약', '코드 검토']
  },
  grok: {
    agent: 'grok',
    role: 'UI, 시각 품질, 자산 및 사용자 관점의 예외 상황을 검토합니다.',
    required: false,
    access: 'read-only',
    pathRules: [],
    capabilities: ['UI/UX', '시각 검토', '예외 상황']
  }
}

type Props = {
  draft: OrchestrationPlaybookDraft
  onChange: (draft: OrchestrationPlaybookDraft) => void
}

function workerLabel(agent: 'claude' | 'grok'): string {
  return agent === 'claude' ? 'Claude' : 'Grok'
}

function workerAccessLabel(access: PlaybookWorker['access']): string {
  return access === 'read-only'
    ? translate(
        'auto.components.settings.OrchestrationPlaybookWorkers.6ce92d1435',
        'Read-only guidance'
      )
    : translate(
        'auto.components.settings.OrchestrationPlaybookWorkers.a69b3bba82',
        'Write guidance'
      )
}

export function OrchestrationPlaybookWorkers({ draft, onChange }: Props): React.JSX.Element {
  const disabledWorkersRef = useRef<Partial<Record<'claude' | 'grok', PlaybookWorker>>>({})

  const setWorkerEnabled = (agent: 'claude' | 'grok', enabled: boolean): void => {
    const current = draft.policy.workers.find((worker) => worker.agent === agent)
    if (!enabled && current) {
      disabledWorkersRef.current[agent] = current
    }
    const workers = enabled
      ? [...draft.policy.workers, disabledWorkersRef.current[agent] ?? WORKER_DEFAULTS[agent]]
      : draft.policy.workers.filter((worker) => worker.agent !== agent)
    onChange({
      ...draft,
      policy: {
        ...draft.policy,
        workers,
        workflow: {
          ...draft.policy.workflow,
          stages: draft.policy.workflow.stages.map((stage) =>
            stage.agent === agent ? { ...stage, agent: 'codex' } : stage
          )
        },
        fallback: {
          ...draft.policy.fallback,
          order: draft.policy.fallback.order.filter((candidate) => candidate !== agent)
        }
      }
    })
  }

  const updateWorker = (agent: 'claude' | 'grok', updates: Partial<PlaybookWorker>): void => {
    onChange({
      ...draft,
      policy: {
        ...draft.policy,
        workers: draft.policy.workers.map((worker) =>
          worker.agent === agent ? { ...worker, ...updates, agent } : worker
        )
      }
    })
  }

  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={translate(
          'auto.components.settings.OrchestrationPlaybookWorkers.46d867c2d7',
          'Sub-agents'
        )}
        description={translate(
          'auto.components.settings.OrchestrationPlaybookWorkers.d40db1070d',
          'Assign focused roles to allowed workers. Access, paths, and capabilities are coordinator guidance; Codex remains the coordinator.'
        )}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {(['claude', 'grok'] as const).map((agent) => {
          const worker = draft.policy.workers.find((candidate) => candidate.agent === agent)
          return (
            <article key={agent} className="space-y-3 rounded-lg border border-border/70 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-medium">{workerLabel(agent)}</h4>
                  {worker ? (
                    <SettingsBadge>{workerAccessLabel(worker.access)}</SettingsBadge>
                  ) : null}
                </div>
                <SettingsSwitch
                  checked={Boolean(worker)}
                  ariaLabel={translate(
                    'auto.components.settings.OrchestrationPlaybookWorkers.335a154e83',
                    '{{agent}} worker',
                    { agent: workerLabel(agent) }
                  )}
                  onChange={() => setWorkerEnabled(agent, !worker)}
                />
              </div>
              {worker ? (
                <>
                  <Textarea
                    value={worker.role}
                    maxLength={2_000}
                    className="min-h-20 resize-y"
                    aria-label={translate(
                      'auto.components.settings.OrchestrationPlaybookWorkers.560aece359',
                      '{{agent}} role',
                      { agent: workerLabel(agent) }
                    )}
                    onChange={(event) => updateWorker(agent, { role: event.target.value })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      value={worker.access}
                      onValueChange={(access: PlaybookWorker['access']) =>
                        updateWorker(agent, { access })
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={translate(
                          'auto.components.settings.OrchestrationPlaybookWorkers.75b3614f62',
                          '{{agent}} access',
                          { agent: workerLabel(agent) }
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="read-only">
                          {translate(
                            'auto.components.settings.OrchestrationPlaybookWorkers.0a63750fde',
                            'Read-only guidance'
                          )}
                        </SelectItem>
                        <SelectItem value="write">
                          {translate(
                            'auto.components.settings.OrchestrationPlaybookWorkers.6f5b2ec442',
                            'Write guidance'
                          )}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <label className="flex h-8 items-center justify-between rounded-md border border-border px-2 text-xs">
                      <span>
                        {translate(
                          'auto.components.settings.OrchestrationPlaybookWorkers.b651efdb98',
                          'Required'
                        )}
                      </span>
                      <SettingsSwitch
                        checked={worker.required}
                        ariaLabel={translate(
                          'auto.components.settings.OrchestrationPlaybookWorkers.b33012d270',
                          '{{agent}} required',
                          { agent: workerLabel(agent) }
                        )}
                        onChange={() => updateWorker(agent, { required: !worker.required })}
                      />
                    </label>
                  </div>
                  <OrchestrationListInput
                    values={worker.pathRules}
                    placeholder={translate(
                      'auto.components.settings.OrchestrationPlaybookWorkers.55e9cd9ccf',
                      'src/main/**, src/shared/**'
                    )}
                    ariaLabel={translate(
                      'auto.components.settings.OrchestrationPlaybookWorkers.4278955782',
                      '{{agent}} path rules',
                      { agent: workerLabel(agent) }
                    )}
                    onValuesChange={(pathRules) => updateWorker(agent, { pathRules })}
                  />
                  <OrchestrationListInput
                    values={worker.capabilities}
                    placeholder={translate(
                      'auto.components.settings.OrchestrationPlaybookWorkers.b6fb992f3a',
                      'architecture, review'
                    )}
                    ariaLabel={translate(
                      'auto.components.settings.OrchestrationPlaybookWorkers.08e0fd2c0c',
                      '{{agent}} capabilities',
                      { agent: workerLabel(agent) }
                    )}
                    onValuesChange={(capabilities) => updateWorker(agent, { capabilities })}
                  />
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {translate(
                    'auto.components.settings.OrchestrationPlaybookWorkers.93b5910438',
                    'This agent will not be dispatched by the playbook.'
                  )}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

export function availableStageAgents(
  draft: OrchestrationPlaybookDraft
): OrchestrationPlaybookAgent[] {
  return ['codex', ...draft.policy.workers.map((worker) => worker.agent)]
}
