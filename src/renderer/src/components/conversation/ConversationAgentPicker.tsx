import { useState } from 'react'
import { ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { useTranslate } from '@/i18n/use-translate'
import type {
  ConversationAgentCapability,
  ConversationOptions
} from '../../../../shared/conversation-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'

export function ConversationAgentPicker({
  agents,
  agentId,
  options,
  disabled,
  onAgent,
  onOptions
}: {
  agents: ConversationAgentCapability[]
  agentId: TuiAgent | null
  options: ConversationOptions
  disabled: boolean
  onAgent: (id: TuiAgent) => void
  onOptions: (options: ConversationOptions) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const selected = agents.find((agent) => agent.id === agentId)
  const model = selected?.models.find((candidate) => candidate.id === options.modelId)
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            role="combobox"
            aria-expanded={open}
            aria-label={t('conversation.agent', 'Agent')}
            className="text-xs"
          >
            {agentId && <AgentIcon agent={agentId} size={14} />}
            {selected?.label ?? agentId ?? t('conversation.selectAgent', 'Select agent')}
            <ChevronsUpDown className="size-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-0">
          <Command>
            <CommandInput placeholder={t('conversation.searchAgents', 'Search agents…')} />
            <CommandList>
              <CommandEmpty>{t('conversation.noAgents', 'No configured agents.')}</CommandEmpty>
              {agents.map((agent) => (
                <CommandItem
                  key={agent.id}
                  value={agent.label}
                  onSelect={() => {
                    onAgent(agent.id)
                    setOpen(false)
                  }}
                >
                  <AgentIcon agent={agent.id} size={14} />
                  <div>
                    <div>{agent.label}</div>
                    {!agent.supported && (
                      <div className="text-xs text-muted-foreground">{agent.reason}</div>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Select
        disabled={disabled || !selected?.supported}
        value={options.modelId ?? '__default'}
        onValueChange={(value) => onOptions({ modelId: value === '__default' ? undefined : value })}
      >
        <SelectTrigger
          size="sm"
          className="max-w-full text-xs"
          aria-label={t('conversation.model', 'Model')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__default">
            {t('conversation.defaultModel', 'Model: agent default')}
          </SelectItem>
          {selected?.models.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        disabled={disabled || !model?.thinkingLevels?.length}
        value={options.effortId ?? '__default'}
        onValueChange={(value) =>
          onOptions({ ...options, effortId: value === '__default' ? undefined : value })
        }
      >
        <SelectTrigger
          size="sm"
          className="text-xs"
          aria-label={t('conversation.effort', 'Effort')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__default">
            {t('conversation.defaultEffort', 'Effort: agent default')}
          </SelectItem>
          {model?.thinkingLevels?.map((level) => (
            <SelectItem key={level.id} value={level.id}>
              {level.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )
}
