import { RefreshCw } from 'lucide-react'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import { Button } from '../ui/button'
import { useTranslate } from '@/i18n/use-translate'

export function OrchestrationPlaybookAvailability({
  controller
}: {
  controller: OrchestrationPlaybooksController
}): React.JSX.Element {
  const t = useTranslate()
  const loading = controller.availability === 'resolving' || controller.availability === 'loading'
  return (
    <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
      <div className="flex items-center justify-between gap-3">
        <span>
          {loading
            ? t(
                'auto.components.settings.OrchestrationPlaybookStatus.921606a357',
                'Loading orchestration playbooks…'
              )
            : controller.availability === 'unsupported'
              ? t(
                  'auto.components.settings.OrchestrationPlaybookStatus.bb2560db40',
                  'Update this Orca runtime to create orchestration playbooks.'
                )
              : (controller.error ??
                t(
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
            {t('auto.components.settings.OrchestrationPlaybookStatus.6327b61fc9', 'Retry')}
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
  const t = useTranslate()
  return (
    <div className="rounded-lg border border-status-warning-border bg-status-warning-background p-3 text-xs text-status-warning-text">
      <p className="mb-1 font-medium">
        {t(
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
