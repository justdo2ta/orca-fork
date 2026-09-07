import { useEffect, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import type { AgentResourceDescriptor } from '../../../../shared/agent-resource-index'
import type { AgentResourceInventoryEntry } from '../../../../shared/agent-resource-inventory'
import { Button } from '../ui/button'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '../ui/command'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsBadge } from './SettingsFormControls'
import { listOrchestrationResourcePickerEntries } from '@/runtime/orchestration-playbook-client'
import type { RuntimeClientTarget } from '@/runtime/runtime-rpc-client'
import { translate } from '@/i18n/i18n'

type Props = {
  target: RuntimeClientTarget | null
  projectId?: string
  disabled?: boolean
  onSelect: (descriptor: AgentResourceDescriptor) => void
}

type PickerScope = 'global' | 'project'
type PickerKind = 'skill' | 'mcp'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function OrchestrationResourcePicker({
  target,
  projectId,
  disabled,
  onSelect
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<PickerScope>(projectId ? 'project' : 'global')
  const [kind, setKind] = useState<PickerKind>('skill')
  const [entries, setEntries] = useState<AgentResourceInventoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [showLoading, setShowLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!projectId && scope === 'project') {
      setScope('global')
    }
  }, [projectId, scope])

  useEffect(() => {
    if (!open || !target || (scope === 'project' && !projectId)) {
      return
    }
    const controller = new AbortController()
    const loadingTimer = window.setTimeout(() => setShowLoading(true), 200)
    setLoading(true)
    setShowLoading(false)
    setEntries([])
    setMessage(null)
    void listOrchestrationResourcePickerEntries(
      target,
      {
        scope,
        ...(scope === 'project' && projectId ? { projectId } : {}),
        kind,
        limit: 500
      },
      controller.signal
    )
      .then((result) => {
        if (controller.signal.aborted) {
          return
        }
        if (result.status === 'unverifiable') {
          setEntries([])
          setMessage(result.message)
          return
        }
        setEntries(result.entries)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setEntries([])
          setMessage(errorMessage(error))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          window.clearTimeout(loadingTimer)
          setShowLoading(false)
          setLoading(false)
        }
      })
    return () => {
      window.clearTimeout(loadingTimer)
      controller.abort()
    }
  }, [kind, open, projectId, scope, target])

  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={disabled || !target}
        onClick={() => setOpen(true)}
      >
        <Search />
        {translate('auto.components.settings.OrchestrationResourcePicker.open', 'Find resource')}
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={translate(
          'auto.components.settings.OrchestrationResourcePicker.title',
          'Connect a stage resource'
        )}
        description={translate(
          'auto.components.settings.OrchestrationResourcePicker.description',
          'Search resources verified by the selected policy host.'
        )}
        contentClassName="overflow-hidden"
      >
        <div className="flex items-center gap-2 border-b border-border p-2">
          <Select value={kind} onValueChange={(value: PickerKind) => setKind(value)}>
            <SelectTrigger
              size="sm"
              className="w-28"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourcePicker.kindLabel',
                'Resource kind'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="skill">
                {translate('auto.components.settings.OrchestrationResourcePicker.skill', 'Skill')}
              </SelectItem>
              <SelectItem value="mcp">
                {translate('auto.components.settings.OrchestrationResourcePicker.mcp', 'MCP')}
              </SelectItem>
            </SelectContent>
          </Select>
          <Select value={scope} onValueChange={(value: PickerScope) => setScope(value)}>
            <SelectTrigger
              size="sm"
              className="w-36"
              aria-label={translate(
                'auto.components.settings.OrchestrationResourcePicker.scopeLabel',
                'Resource scope'
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {projectId ? (
                <SelectItem value="project">
                  {translate(
                    'auto.components.settings.OrchestrationResourcePicker.runProject',
                    'Run project'
                  )}
                </SelectItem>
              ) : null}
              <SelectItem value="global">
                {translate('auto.components.settings.OrchestrationResourcePicker.global', 'Global')}
              </SelectItem>
            </SelectContent>
          </Select>
          {showLoading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
        </div>
        <CommandInput
          placeholder={translate(
            'auto.components.settings.OrchestrationResourcePicker.searchPlaceholder',
            'Search by name, provider, or source…'
          )}
        />
        <CommandList>
          {message ? (
            <p className="p-4 text-sm text-muted-foreground">{message}</p>
          ) : showLoading ? (
            <p className="p-4 text-sm text-muted-foreground">
              {translate(
                'auto.components.settings.OrchestrationResourcePicker.loading',
                'Checking resources on this host…'
              )}
            </p>
          ) : null}
          {!loading && !message ? (
            <CommandEmpty>
              {translate(
                'auto.components.settings.OrchestrationResourcePicker.empty',
                'No matching resources were found on this host.'
              )}
            </CommandEmpty>
          ) : null}
          <CommandGroup>
            {entries.map(({ descriptor }) => (
              <CommandItem
                key={descriptor.id}
                value={`${descriptor.displayName} ${descriptor.provider ?? ''} ${descriptor.sourceHint}`}
                disabled={descriptor.availability !== 'available'}
                onSelect={() => {
                  onSelect(descriptor)
                  setOpen(false)
                }}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{descriptor.displayName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {descriptor.relativePath} · {descriptor.sourceHint}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <SettingsBadge>{descriptor.provider ?? descriptor.kind}</SettingsBadge>
                  {descriptor.availability !== 'available' ? (
                    <SettingsBadge>{descriptor.availability}</SettingsBadge>
                  ) : null}
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  )
}
