import { Copy, ShieldCheck, Users } from 'lucide-react'
import type { OrchestrationPlaybookTemplate } from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { SettingsBadge, SettingsSubsectionHeader } from './form-controls/SettingsFormControls'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

type OrchestrationPlaybookTemplatesProps = {
  templates: readonly OrchestrationPlaybookTemplate[]
  busy: boolean
  onClone: (templateId: string) => void
}

function strategyLabel(
  strategy: OrchestrationPlaybookTemplate['policy']['workflow']['strategy']
): string {
  const labels = {
    adaptive: translate(
      'auto.components.settings.OrchestrationPlaybookWorkflow.e1e4c8c9cc',
      'Adaptive'
    ),
    sequential: translate(
      'auto.components.settings.OrchestrationPlaybookWorkflow.a7fece4347',
      'Sequential'
    ),
    parallel: translate(
      'auto.components.settings.OrchestrationPlaybookWorkflow.48920c071f',
      'Parallel'
    ),
    dag: translate('auto.components.settings.OrchestrationPlaybookWorkflow.788e72c352', 'DAG')
  } as const
  return labels[strategy]
}

export function OrchestrationPlaybookTemplates({
  templates,
  busy,
  onClone
}: OrchestrationPlaybookTemplatesProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.OrchestrationPlaybookTemplates.6296211f01',
          'Start from a Codex-led sample'
        )}
        description={t(
          'auto.components.settings.OrchestrationPlaybookTemplates.bb2ac88807',
          'Each sample keeps Codex as coordinator and assigns focused work to Claude and Grok.'
        )}
      />
      <div className="grid gap-3 xl:grid-cols-3">
        {templates.map((template) => (
          <article
            key={template.id}
            className="flex min-w-0 flex-col gap-3 rounded-lg border border-border/70 bg-background/40 p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <ShieldCheck className="mt-0.5 size-4 text-foreground" />
              <SettingsBadge tone="accent">
                {t(
                  'auto.components.settings.OrchestrationPlaybookTemplates.bc978075ff',
                  'Codex lead'
                )}
              </SettingsBadge>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h4 className="text-sm font-medium">{template.name}</h4>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {template.description}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <Users className="size-3" />
              <span>
                {t(
                  'auto.components.settings.OrchestrationPlaybookTemplates.093315f3f1',
                  'Claude + Grok'
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span>{strategyLabel(template.policy.workflow.strategy)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {t(
                  'auto.components.settings.OrchestrationPlaybookTemplates.b31d350d33',
                  '{{count}} stages',
                  { count: template.policy.workflow.stages.length }
                )}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onClone(template.id)}
            >
              <Copy />
              {t(
                'auto.components.settings.OrchestrationPlaybookTemplates.2f3a612c68',
                'Customize sample'
              )}
            </Button>
          </article>
        ))}
      </div>
    </section>
  )
}
