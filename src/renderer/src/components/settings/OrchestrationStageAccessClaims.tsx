import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { OrchestrationListInput } from './OrchestrationListInput'
import type { PlaybookStageV2 } from './orchestration-playbook-draft'
import { translate } from '@/i18n/i18n'

type Props = {
  stage: PlaybookStageV2
  onChange: (stage: PlaybookStageV2) => void
}

export function OrchestrationStageAccessClaims({ stage, onChange }: Props): React.JSX.Element {
  return (
    <div className="grid gap-2 border-t border-border/60 pt-3 md:grid-cols-[9rem_1fr_1fr]">
      <div className="space-y-1">
        <label className="text-xs font-medium">
          {translate(
            'auto.components.settings.OrchestrationStageAccessClaims.requiredAccess',
            'Required access'
          )}
        </label>
        <Select
          value={stage.requiredAccess}
          onValueChange={(requiredAccess: PlaybookStageV2['requiredAccess']) =>
            onChange({ ...stage, requiredAccess })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label={translate(
              'auto.components.settings.OrchestrationStageAccessClaims.requiredAccess',
              'Required access'
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="read-only">
              {translate(
                'auto.components.settings.OrchestrationStageAccessClaims.readOnly',
                'Read only'
              )}
            </SelectItem>
            <SelectItem value="write">
              {translate('auto.components.settings.OrchestrationStageAccessClaims.write', 'Write')}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium">
          {translate(
            'auto.components.settings.OrchestrationStageAccessClaims.readPaths',
            'Read path claims'
          )}
        </label>
        <OrchestrationListInput
          values={stage.pathClaims.read}
          placeholder={translate(
            'auto.components.settings.OrchestrationStageAccessClaims.readPlaceholder',
            'src/**, docs/**'
          )}
          ariaLabel={translate(
            'auto.components.settings.OrchestrationStageAccessClaims.readPaths',
            'Read path claims'
          )}
          onValuesChange={(read) =>
            onChange({ ...stage, pathClaims: { ...stage.pathClaims, read } })
          }
        />
      </div>
      <div className="space-y-1">
        <label className="text-xs font-medium">
          {translate(
            'auto.components.settings.OrchestrationStageAccessClaims.writePaths',
            'Write path claims'
          )}
        </label>
        <OrchestrationListInput
          values={stage.pathClaims.write}
          placeholder={translate(
            'auto.components.settings.OrchestrationStageAccessClaims.writePlaceholder',
            'src/**'
          )}
          ariaLabel={translate(
            'auto.components.settings.OrchestrationStageAccessClaims.writePaths',
            'Write path claims'
          )}
          onValuesChange={(write) =>
            onChange({ ...stage, pathClaims: { ...stage.pathClaims, write } })
          }
        />
      </div>
    </div>
  )
}
