import { RefreshCw } from 'lucide-react'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import { Button } from '../ui/button'
import { translate } from '@/i18n/i18n'

export function OrchestrationPlaybookAvailability({
  controller
}: {
  controller: OrchestrationPlaybooksController
}): React.JSX.Element {
  const loading = controller.availability === 'resolving' || controller.availability === 'loading'
  return (
    <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
      <div className="flex items-center justify-between gap-3">
        <span>
          {loading
            ? translate(
                'auto.components.settings.OrchestrationPlaybookStatus.921606a357',
                'Loading orchestration playbooks…'
              )
            : controller.availability === 'unsupported'
              ? translate(
                  'auto.components.settings.OrchestrationPlaybookStatus.bb2560db40',
                  'Update this Orca runtime to create orchestration playbooks.'
                )
              : (controller.error ??
                translate(
                  'auto.components.settings.OrchestrationPlaybookStatus.81a4f77b8f',
                  'Could not load orchestration playbooks.'
                ))}
        </span>
        {!loading ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void controller.refresh()}
          >
            <RefreshCw />
            {translate('auto.components.settings.OrchestrationPlaybookStatus.6327b61fc9', 'Retry')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function OrchestrationPlaybookValidationIssues({
  issues
}: {
  issues: readonly { path: string; message: string }[]
}): React.JSX.Element {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
      <p className="mb-1 font-medium">
        {translate(
          'auto.components.settings.OrchestrationPlaybookStatus.7705a40821',
          'Fix these policy issues before saving:'
        )}
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {issues.map((issue) => (
          <li key={`${issue.path}:${issue.message}`}>
            <code>{issue.path}</code>: {issue.message}
          </li>
        ))}
      </ul>
    </div>
  )
}
