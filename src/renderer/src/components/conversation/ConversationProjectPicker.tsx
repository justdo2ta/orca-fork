import { useEffect, useState } from 'react'
import { Check, FolderSearch, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { translate } from '@/i18n/i18n'
import type { ConversationApi, ConversationProject } from '../../../../shared/conversation-types'

export function ConversationProjectPicker({
  api,
  label,
  selected,
  disabled,
  onSelect
}: {
  api: ConversationApi
  label?: string
  selected: ConversationProject | null
  disabled: boolean
  onSelect: (project: ConversationProject | null) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [projects, setProjects] = useState<ConversationProject[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    let cancelled = false
    setLoading(true)
    setProjects([])
    const timer = setTimeout(() => {
      void api
        .projects(query)
        .then((result) => {
          if (cancelled) {
            return
          }
          setProjects(result)
          setError(null)
        })
        .catch((cause: unknown) => {
          if (!cancelled) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false)
          }
        })
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [api, open, query])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          className="max-w-full text-xs"
        >
          <FolderSearch />
          <span className="truncate">
            {label ?? selected?.label ?? translate('conversation.general', 'General')}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={translate(
              'conversation.searchProjects',
              'Search projects, paths or hosts…'
            )}
          />
          <CommandList>
            <CommandItem
              value="general"
              onSelect={() => {
                onSelect(null)
                setOpen(false)
              }}
            >
              {!selected && <Check className="size-3.5" />}
              {translate('conversation.general', 'General')}
              <span className="text-xs text-muted-foreground">
                {translate('conversation.noProject', 'No project required')}
              </span>
            </CommandItem>
            {loading && (
              <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {translate('conversation.loadingProjects', 'Loading projects…')}
              </div>
            )}
            {error && (
              <p role="alert" className="p-3 text-xs text-destructive">
                {error}
              </p>
            )}
            {!loading && !error && projects.length === 0 && (
              <p className="p-3 text-xs text-muted-foreground">
                {translate(
                  'conversation.noProjects',
                  'No matching projects. You can ask a general question.'
                )}
              </p>
            )}
            <CommandEmpty>
              {translate(
                'conversation.noProjects',
                'No matching projects. You can ask a general question.'
              )}
            </CommandEmpty>
            {projects.map((project) => (
              <CommandItem
                key={`${project.setupId}:${project.workspaceId ?? ''}`}
                value={`${project.setupId}:${project.workspaceId ?? ''}`}
                disabled={!project.supported}
                onSelect={() => {
                  onSelect(project)
                  setOpen(false)
                }}
                className="items-start"
              >
                <div className="min-w-0">
                  <div>{project.label}</div>
                  <div className="break-all text-xs text-muted-foreground">
                    {project.hostLabel} · {project.path}
                  </div>
                  {!project.supported && (
                    <div className="text-xs text-muted-foreground">{project.reason}</div>
                  )}
                </div>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
