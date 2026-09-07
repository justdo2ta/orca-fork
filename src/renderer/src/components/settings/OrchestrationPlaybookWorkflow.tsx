import { Plus } from 'lucide-react'
import { Button } from '../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsRow, SettingsSubsectionHeader } from './SettingsFormControls'
import {
  createStage,
  reorderStage,
  type OrchestrationPlaybookDraft,
  type PlaybookStage
} from './orchestration-playbook-draft'
import { availableStageAgents } from './OrchestrationPlaybookWorkers'
import { OrchestrationWorkflowStageRow } from './OrchestrationWorkflowStageRow'
import { translate } from '@/i18n/i18n'
import type { RuntimeClientTarget } from '@/runtime/runtime-rpc-client'

type Props = {
  draft: OrchestrationPlaybookDraft
  target: RuntimeClientTarget | null
  projectId?: string
  onChange: (draft: OrchestrationPlaybookDraft) => void
}

export function OrchestrationPlaybookWorkflow({
  draft,
  target,
  projectId,
  onChange
}: Props): React.JSX.Element {
  const setStages = (stages: PlaybookStage[]): void => {
    if (draft.policy.schemaVersion === 2) {
      onChange({
        ...draft,
        policy: {
          ...draft.policy,
          workflow: {
            ...draft.policy.workflow,
            stages: stages as typeof draft.policy.workflow.stages
          }
        }
      })
      return
    }
    onChange({
      ...draft,
      policy: {
        ...draft.policy,
        workflow: {
          ...draft.policy.workflow,
          stages: stages as typeof draft.policy.workflow.stages
        }
      }
    })
  }
  const stages: PlaybookStage[] = draft.policy.workflow.stages
  const updateStage = (index: number, next: PlaybookStage): void => {
    setStages(stages.map((stage, stageIndex) => (stageIndex === index ? next : stage)))
  }
  const removeStage = (index: number): void => {
    const removedId = stages[index].id
    setStages(
      stages
        .filter((_, stageIndex) => stageIndex !== index)
        .map((stage) => ({
          ...stage,
          dependsOn: stage.dependsOn.filter((id) => id !== removedId)
        }))
    )
  }

  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={translate(
          'auto.components.settings.OrchestrationPlaybookWorkflow.f1c05ee4cd',
          'Workflow stages'
        )}
        description={translate(
          'auto.components.settings.OrchestrationPlaybookWorkflow.8c113a2cf6',
          'Stage order, modes, and dependencies guide Codex. Maximum parallel workers is enforced by the runtime.'
        )}
        action={
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setStages([...stages, createStage(stages, draft.policy.schemaVersion)])}
          >
            <Plus />
            {translate(
              'auto.components.settings.OrchestrationPlaybookWorkflow.80ecad95b2',
              'Add stage'
            )}
          </Button>
        }
      />
      <SettingsRow
        label={translate(
          'auto.components.settings.OrchestrationPlaybookWorkflow.4ce7bc6c84',
          'Execution strategy'
        )}
        control={
          <div className="flex gap-2">
            <Select
              value={draft.policy.workflow.strategy}
              onValueChange={(strategy: typeof draft.policy.workflow.strategy) =>
                onChange({
                  ...draft,
                  policy: {
                    ...draft.policy,
                    workflow: { ...draft.policy.workflow, strategy }
                  } as OrchestrationPlaybookDraft['policy']
                })
              }
            >
              <SelectTrigger
                size="sm"
                className="w-32"
                aria-label={translate(
                  'auto.components.settings.OrchestrationPlaybookWorkflow.c2e1e21d8e',
                  'Workflow strategy'
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="adaptive">
                  {translate(
                    'auto.components.settings.OrchestrationPlaybookWorkflow.e1e4c8c9cc',
                    'Adaptive'
                  )}
                </SelectItem>
                <SelectItem value="sequential">
                  {translate(
                    'auto.components.settings.OrchestrationPlaybookWorkflow.a7fece4347',
                    'Sequential'
                  )}
                </SelectItem>
                <SelectItem value="parallel">
                  {translate(
                    'auto.components.settings.OrchestrationPlaybookWorkflow.48920c071f',
                    'Parallel'
                  )}
                </SelectItem>
                <SelectItem value="dag">
                  {translate(
                    'auto.components.settings.OrchestrationPlaybookWorkflow.788e72c352',
                    'DAG'
                  )}
                </SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={String(draft.policy.workflow.maxParallel)}
              onValueChange={(value) =>
                onChange({
                  ...draft,
                  policy: {
                    ...draft.policy,
                    workflow: { ...draft.policy.workflow, maxParallel: Number(value) }
                  } as OrchestrationPlaybookDraft['policy']
                })
              }
            >
              <SelectTrigger
                size="sm"
                className="w-20"
                aria-label={translate(
                  'auto.components.settings.OrchestrationPlaybookWorkflow.25db496384',
                  'Maximum parallel workers'
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 8 }, (_, index) => index + 1).map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
      <div className="space-y-2">
        {stages.map((stage, index) => (
          <OrchestrationWorkflowStageRow
            key={stage.id}
            stage={stage}
            index={index}
            stageCount={stages.length}
            agents={availableStageAgents(draft)}
            target={target}
            projectId={projectId}
            onChange={(next) => updateStage(index, next)}
            onMove={(offset) => setStages(reorderStage(stages, index, offset))}
            onRemove={() => removeStage(index)}
          />
        ))}
      </div>
    </section>
  )
}
