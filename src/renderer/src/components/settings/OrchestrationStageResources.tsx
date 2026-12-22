import { Plug, Sparkles } from 'lucide-react'
import type { AgentResourceDescriptor } from '../../../../shared/agent-resource-index'
import type { StageResourceBinding } from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { OrchestrationResourceBindingEditor } from './OrchestrationResourceBindingEditor'
import { OrchestrationResourcePicker } from './OrchestrationResourcePicker'
import { SettingsBadge } from './form-controls/SettingsFormControls'
import { createResourceBinding, type PlaybookStageV2 } from './orchestration-playbook-draft'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'

type Props = {
  stage: PlaybookStageV2
  target: RuntimeClientTarget | null
  projectId?: string
  onChange: (stage: PlaybookStageV2) => void
}

export function OrchestrationStageResources({
  stage,
  target,
  projectId,
  onChange
}: Props): React.JSX.Element {
  const t = useTranslate()
  const bindings = stage.resourceBindings
  const skillCount = bindings.filter((binding) => binding.kind === 'skill').length
  const mcpCount = bindings.length - skillCount
  const updateBinding = (index: number, binding: StageResourceBinding): void => {
    onChange({
      ...stage,
      resourceBindings: bindings.map((candidate, candidateIndex) =>
        candidateIndex === index ? binding : candidate
      )
    })
  }
  const addBinding = (kind: StageResourceBinding['kind']): void => {
    onChange({ ...stage, resourceBindings: [...bindings, createResourceBinding(bindings, kind)] })
  }
  const selectResource = (descriptor: AgentResourceDescriptor): void => {
    if ((descriptor.kind !== 'skill' && descriptor.kind !== 'mcp') || !descriptor.provider) {
      return
    }
    const binding = createResourceBinding(bindings, descriptor.kind)
    onChange({
      ...stage,
      resourceBindings: [
        ...bindings,
        {
          ...binding,
          selector: {
            scope: descriptor.scope === 'global' ? 'global' : 'run-project',
            executionHost: { kind: 'run-host' },
            provider: descriptor.provider,
            logicalKey: descriptor.logicalKey,
            sourceHint: descriptor.sourceHint
          }
        }
      ]
    })
  }
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <p className="text-xs font-medium">
            {t('auto.components.settings.OrchestrationStageResources.title', 'Connected resources')}
          </p>
          <SettingsBadge>
            {t('auto.components.settings.OrchestrationStageResources.skill', 'Skill')} {skillCount}
          </SettingsBadge>
          <SettingsBadge>
            {t('auto.components.settings.OrchestrationStageResources.mcp', 'MCP')} {mcpCount}
          </SettingsBadge>
        </div>
        <div className="flex items-center gap-1">
          <OrchestrationResourcePicker
            target={target}
            projectId={projectId}
            disabled={bindings.length >= 30}
            onSelect={selectResource}
          />
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={bindings.length >= 30}
            onClick={() => addBinding('skill')}
          >
            <Sparkles />
            {t(
              'auto.components.settings.OrchestrationStageResources.addSkill',
              'Add Skill manually'
            )}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={bindings.length >= 30}
            onClick={() => addBinding('mcp')}
          >
            <Plug />
            {t('auto.components.settings.OrchestrationStageResources.addMcp', 'Add MCP manually')}
          </Button>
        </div>
      </div>
      {bindings.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
          {t(
            'auto.components.settings.OrchestrationStageResources.empty',
            'No resources are connected to this stage.'
          )}
        </p>
      ) : (
        <div className="space-y-2">
          {bindings.map((binding, index) => (
            <OrchestrationResourceBindingEditor
              key={index}
              binding={binding}
              index={index}
              onChange={(next) => updateBinding(index, next)}
              onRemove={() =>
                onChange({
                  ...stage,
                  resourceBindings: bindings.filter((_, candidateIndex) => candidateIndex !== index)
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
