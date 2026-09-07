import type {
  AgentResourceSelector,
  StageResourceBinding
} from '../../../../shared/orchestration-playbook-types'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { OrchestrationResourceExecutionFields } from './OrchestrationResourceExecutionFields'
import { translate } from '@/i18n/i18n'

type Props = {
  binding: StageResourceBinding
  onChange: (binding: StageResourceBinding) => void
}

const SKILL_PROVIDERS = ['codex', 'claude', 'agent-skills'] as const
const MCP_PROVIDERS = ['workspace', 'cursor', 'claude'] as const

function changeScope(
  selector: AgentResourceSelector,
  scope: AgentResourceSelector['scope']
): AgentResourceSelector {
  const common = {
    executionHost: selector.executionHost,
    provider: selector.provider,
    logicalKey: selector.logicalKey,
    ...(selector.sourceHint ? { sourceHint: selector.sourceHint } : {})
  }
  return scope === 'fixed-project'
    ? { ...common, scope, projectId: selector.scope === scope ? selector.projectId : '' }
    : { ...common, scope }
}

function updateSelector(
  binding: StageResourceBinding,
  updates: Partial<Pick<AgentResourceSelector, 'provider' | 'logicalKey' | 'sourceHint'>>
): StageResourceBinding {
  return { ...binding, selector: { ...binding.selector, ...updates } }
}

export function OrchestrationResourceBindingFields({
  binding,
  onChange
}: Props): React.JSX.Element {
  const providers = binding.kind === 'skill' ? SKILL_PROVIDERS : MCP_PROVIDERS
  return (
    <>
      <div className="grid gap-2 md:grid-cols-3">
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.scope',
              'Scope'
            )}
          </Label>
          <Select
            value={binding.selector.scope}
            onValueChange={(scope: AgentResourceSelector['scope']) =>
              onChange({ ...binding, selector: changeScope(binding.selector, scope) })
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourceBindingEditor.scope',
                'Scope'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="run-project">
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.runProject',
                  'Run project'
                )}
              </SelectItem>
              <SelectItem value="global">
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.global',
                  'Global'
                )}
              </SelectItem>
              <SelectItem value="fixed-project">
                {translate(
                  'auto.components.settings.OrchestrationResourceBindingEditor.fixedProject',
                  'Fixed project'
                )}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.provider',
              'Provider'
            )}
          </Label>
          <Select
            value={binding.selector.provider}
            onValueChange={(provider) => onChange(updateSelector(binding, { provider }))}
          >
            <SelectTrigger
              size="sm"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourceBindingEditor.provider',
                'Provider'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {providers.map((provider) => (
                <SelectItem key={provider} value={provider}>
                  {provider}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.logicalKey',
              'Resource name'
            )}
          </Label>
          <Input
            value={binding.selector.logicalKey}
            placeholder={
              binding.kind === 'skill'
                ? translate(
                    'auto.components.settings.OrchestrationResourceBindingEditor.skillPlaceholder',
                    'skill-name'
                  )
                : translate(
                    'auto.components.settings.OrchestrationResourceBindingEditor.mcpPlaceholder',
                    'server-name'
                  )
            }
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.logicalKey',
              'Resource name'
            )}
            onChange={(event) =>
              onChange(updateSelector(binding, { logicalKey: event.target.value }))
            }
          />
        </div>
      </div>
      {binding.selector.scope === 'fixed-project' ? (
        <div className="space-y-1">
          <Label>
            {translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.projectId',
              'Fixed project ID'
            )}
          </Label>
          <Input
            value={binding.selector.projectId}
            aria-label={translate(
              'auto.components.settings.OrchestrationResourceBindingEditor.projectId',
              'Fixed project ID'
            )}
            onChange={(event) => {
              if (binding.selector.scope === 'fixed-project') {
                onChange({
                  ...binding,
                  selector: { ...binding.selector, projectId: event.target.value }
                })
              }
            }}
          />
        </div>
      ) : null}
      <OrchestrationResourceExecutionFields binding={binding} onChange={onChange} />
    </>
  )
}
