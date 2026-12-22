import { AlertTriangle, CheckCircle2, Eye } from 'lucide-react'
import type { OrchestrationPlaybookPreview } from '@/runtime/orchestration-playbook-client'
import { Button } from '../ui/button'
import { SettingsBadge, SettingsSubsectionHeader } from './form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'

type Props = {
  preview: OrchestrationPlaybookPreview | null
  busy: boolean
  dirty: boolean
  onPreview: () => void
}

export function OrchestrationPlaybookPreviewPanel({
  preview,
  busy,
  dirty,
  onPreview
}: Props): React.JSX.Element {
  const t = useTranslate()
  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.OrchestrationPlaybookPreviewPanel.fd8e22eed5',
          'Dry-run preview'
        )}
        description={t(
          'auto.components.settings.OrchestrationPlaybookPreviewPanel.82d7fd280e',
          'Validate the saved policy and inspect the exact guidance agents will receive.'
        )}
        action={
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || dirty}
            onClick={onPreview}
          >
            <Eye />
            {t('auto.components.settings.OrchestrationPlaybookPreviewPanel.143c0b8b56', 'Preview')}
          </Button>
        }
      />
      {dirty ? (
        <p className="text-xs text-status-warning-text">
          {t(
            'auto.components.settings.OrchestrationPlaybookPreviewPanel.57f8f0b039',
            'Save changes before previewing.'
          )}
        </p>
      ) : null}
      {preview ? (
        <div className="space-y-3 rounded-lg border border-border/70 p-3">
          <div className="flex items-center gap-2">
            {preview.issues.length === 0 ? (
              <CheckCircle2 className="size-4 text-status-success" />
            ) : (
              <AlertTriangle className="size-4 text-status-warning" />
            )}
            <SettingsBadge tone={preview.issues.length === 0 ? 'accent' : 'neutral'}>
              {preview.issues.length === 0
                ? t(
                    'auto.components.settings.OrchestrationPlaybookPreviewPanel.a3db68d010',
                    'Valid policy'
                  )
                : t(
                    'auto.components.settings.OrchestrationPlaybookPreviewPanel.6aa2bc2f12',
                    '{{count}} issues',
                    { count: preview.issues.length }
                  )}
            </SettingsBadge>
          </div>
          {preview.issues.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-xs text-status-warning-text">
              {preview.issues.map((issue) => (
                <li key={`${issue.path}:${issue.message}`}>
                  <code>{issue.path}</code>: {issue.message}
                </li>
              ))}
            </ul>
          ) : null}
          <details>
            <summary className="cursor-pointer text-xs font-medium">
              {t(
                'auto.components.settings.OrchestrationPlaybookPreviewPanel.e4839b62ab',
                'Codex guidance'
              )}
            </summary>
            <pre className="mt-2 max-h-64 overflow-auto scrollbar-sleek whitespace-pre-wrap rounded-md bg-muted/40 p-2 text-[11px]">
              {preview.coordinatorGuidance}
            </pre>
          </details>
          {(['claude', 'grok'] as const).map((agent) =>
            preview.workerGuidance[agent] ? (
              <details key={agent}>
                <summary className="cursor-pointer text-xs font-medium">
                  {t(
                    'auto.components.settings.OrchestrationPlaybookPreviewPanel.576a8b31b2',
                    '{{agent}} guidance',
                    { agent: agent === 'claude' ? 'Claude' : 'Grok' }
                  )}
                </summary>
                <pre className="mt-2 max-h-64 overflow-auto scrollbar-sleek whitespace-pre-wrap rounded-md bg-muted/40 p-2 text-[11px]">
                  {preview.workerGuidance[agent]}
                </pre>
              </details>
            ) : null
          )}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
          {t(
            'auto.components.settings.OrchestrationPlaybookPreviewPanel.313aedf6d4',
            'Preview a saved playbook before activating it.'
          )}
        </p>
      )}
    </section>
  )
}
