import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import type { OrchestrationPlaybookAgent } from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { OrchestrationListInput } from './OrchestrationListInput'
import { OrchestrationStageAccessClaims } from './OrchestrationStageAccessClaims'
import { OrchestrationStageResources } from './OrchestrationStageResources'
import { isPlaybookStageV2, type PlaybookStage } from './orchestration-playbook-draft'
import { translate } from '@/i18n/i18n'
import type { RuntimeClientTarget } from '@/runtime/runtime-rpc-client'

type Props = {
  stage: PlaybookStage
  index: number
  stageCount: number
  agents: readonly OrchestrationPlaybookAgent[]
  target: RuntimeClientTarget | null
  projectId?: string
  onChange: (stage: PlaybookStage) => void
  onMove: (offset: -1 | 1) => void
  onRemove: () => void
}

function agentLabel(agent: OrchestrationPlaybookAgent): string {
  if (agent === 'codex') {
    return translate('auto.components.settings.OrchestrationPlaybookWorkflow.005d5591de', 'Codex')
  }
  if (agent === 'claude') {
    return translate('auto.components.settings.OrchestrationPlaybookWorkflow.a1f8dbe2f1', 'Claude')
  }
  return translate('auto.components.settings.OrchestrationPlaybookWorkflow.280ba32d5b', 'Grok')
}

export function OrchestrationWorkflowStageRow({
  stage,
  index,
  stageCount,
  agents,
  target,
  projectId,
  onChange,
  onMove,
  onRemove
}: Props): React.JSX.Element {
  return (
    <article className="space-y-3 rounded-lg border border-border/60 p-3">
      <div className="grid grid-cols-[auto_minmax(7rem,0.8fr)_minmax(10rem,1.3fr)_7rem_8rem_minmax(8rem,1fr)_auto] items-center gap-2">
        <div className="flex flex-col">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={index === 0}
            aria-label={translate(
              'auto.components.settings.OrchestrationPlaybookWorkflow.23d370cfda',
              'Move stage {{number}} up',
              { number: index + 1 }
            )}
            onClick={() => onMove(-1)}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={index === stageCount - 1}
            aria-label={translate(
              'auto.components.settings.OrchestrationPlaybookWorkflow.448b4fe2f2',
              'Move stage {{number}} down',
              { number: index + 1 }
            )}
            onClick={() => onMove(1)}
          >
            <ArrowDown />
          </Button>
        </div>
        <Input
          value={stage.id}
          readOnly
          className="bg-muted/30 text-muted-foreground"
          aria-label={translate(
            'auto.components.settings.OrchestrationPlaybookWorkflow.ea6cc33be3',
            'Stage {{number}} ID',
            { number: index + 1 }
          )}
        />
        <Input
          value={stage.name}
          aria-label={translate(
            'auto.components.settings.OrchestrationPlaybookWorkflow.d3b4bbdad0',
            'Stage {{number}} name',
            { number: index + 1 }
          )}
          onChange={(event) => onChange({ ...stage, name: event.target.value })}
        />
        <Select
          value={stage.agent}
          onValueChange={(agent: PlaybookStage['agent']) => onChange({ ...stage, agent })}
        >
          <SelectTrigger
            size="sm"
            aria-label={translate(
              'auto.components.settings.OrchestrationPlaybookWorkflow.049d02570c',
              'Stage {{number}} agent',
              { number: index + 1 }
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {agents.map((agent) => (
              <SelectItem key={agent} value={agent}>
                {agentLabel(agent)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={stage.mode}
          onValueChange={(mode: PlaybookStage['mode']) => onChange({ ...stage, mode })}
        >
          <SelectTrigger
            size="sm"
            aria-label={translate(
              'auto.components.settings.OrchestrationPlaybookWorkflow.4d67f39ae9',
              'Stage {{number}} mode',
              { number: index + 1 }
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="plan">
              {translate(
                'auto.components.settings.OrchestrationPlaybookWorkflow.5fc251576e',
                'Plan'
              )}
            </SelectItem>
            <SelectItem value="review">
              {translate(
                'auto.components.settings.OrchestrationPlaybookWorkflow.457dd55184',
                'Review'
              )}
            </SelectItem>
            <SelectItem value="implementation">
              {translate(
                'auto.components.settings.OrchestrationPlaybookWorkflow.cad39a154b',
                'Implement'
              )}
            </SelectItem>
            <SelectItem value="integration">
              {translate(
                'auto.components.settings.OrchestrationPlaybookWorkflow.b21f28ce43',
                'Integrate'
              )}
            </SelectItem>
            <SelectItem value="verification">
              {translate(
                'auto.components.settings.OrchestrationPlaybookWorkflow.19da531a1f',
                'Verify'
              )}
            </SelectItem>
          </SelectContent>
        </Select>
        <OrchestrationListInput
          values={stage.dependsOn}
          placeholder={translate(
            'auto.components.settings.OrchestrationPlaybookWorkflow.e1bce44c30',
            'Depends on IDs'
          )}
          ariaLabel={translate(
            'auto.components.settings.OrchestrationPlaybookWorkflow.4bdd5a35d4',
            'Stage {{number}} dependencies',
            { number: index + 1 }
          )}
          onValuesChange={(dependsOn) => onChange({ ...stage, dependsOn })}
        />
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          disabled={stageCount === 1}
          aria-label={translate(
            'auto.components.settings.OrchestrationPlaybookWorkflow.97ea264771',
            'Remove stage {{number}}',
            { number: index + 1 }
          )}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
      {isPlaybookStageV2(stage) ? (
        <>
          <OrchestrationStageAccessClaims stage={stage} onChange={onChange} />
          <OrchestrationStageResources
            stage={stage}
            target={target}
            projectId={projectId}
            onChange={onChange}
          />
        </>
      ) : null}
    </article>
  )
}
