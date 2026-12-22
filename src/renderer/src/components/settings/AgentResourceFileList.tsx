import { FileCode2 } from 'lucide-react'
import {
  AGENT_RESOURCE_CATEGORIES,
  type AgentResourceCategory,
  type AgentResourceFile
} from './agent-resource-files'
import { SettingsBadge } from './form-controls/SettingsFormControls'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'

export function getAgentResourceCategoryLabel(category: AgentResourceCategory): string {
  const labels: Record<AgentResourceCategory, string> = {
    instructions: translate(
      'auto.components.settings.AgentResourceFileList.instructions',
      'Instructions'
    ),
    skills: translate('auto.components.settings.AgentResourceFileList.skills', 'Skills'),
    mcp: translate('auto.components.settings.AgentResourceFileList.mcp', 'MCP'),
    prompts: translate('auto.components.settings.AgentResourceFileList.prompts', 'Prompts'),
    'agent-config': translate(
      'auto.components.settings.AgentResourceFileList.agentConfig',
      'Agent config'
    ),
    other: translate('auto.components.settings.AgentResourceFileList.other', 'Other AI files')
  }
  return labels[category]
}

type Props = {
  files: readonly AgentResourceFile[]
  selectedPath: string | null
  disabled: boolean
  onSelect: (path: string) => void
}

export function AgentResourceFileList({
  files,
  selectedPath,
  disabled,
  onSelect
}: Props): React.JSX.Element {
  return (
    <div className="scrollbar-sleek max-h-[34rem] space-y-4 overflow-y-auto pr-1">
      {AGENT_RESOURCE_CATEGORIES.map((category) => {
        const categoryFiles = files.filter((file) => file.category === category)
        if (categoryFiles.length === 0) {
          return null
        }
        return (
          <section key={category} className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {getAgentResourceCategoryLabel(category)}
              </h4>
              <SettingsBadge tone="muted">{categoryFiles.length}</SettingsBadge>
            </div>
            <div className="space-y-1">
              {categoryFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  disabled={disabled}
                  aria-current={selectedPath === file.path ? 'page' : undefined}
                  onClick={() => onSelect(file.path)}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left text-xs outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
                    selectedPath === file.path
                      ? 'border-foreground/20 bg-accent text-accent-foreground'
                      : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground'
                  )}
                >
                  <FileCode2 className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 break-all font-mono leading-5">{file.path}</span>
                </button>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
