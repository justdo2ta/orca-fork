import { useState } from 'react'
import { Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription
} from '@/components/ui/sheet'
import { useAgentTeams } from '@/hooks/useAgentTeams'
import { useTeamPaneTarget } from './useTeamPaneTarget'
import { useTeamRuns } from './useTeamRuns'
import { TeamSessionPanel } from './TeamSessionPanel'
import { teamText } from './team-copy'

export function TerminalTeamButton({
  tabId,
  paneKey,
  worktreeId
}: {
  tabId: string
  paneKey: string
  worktreeId: string
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="pane-title"
            size="icon-xs"
            className="pane-title-split-trigger"
            aria-label={teamText('selectTeam')}
            onClick={(event) => {
              event.stopPropagation()
              setOpen(true)
            }}
          >
            <Users className="size-3" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {teamText('selectTeam')}
        </TooltipContent>
      </Tooltip>
      <SheetContent
        className="w-full sm:max-w-xl"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <SheetHeader>
          <SheetTitle>{teamText('title')}</SheetTitle>
          <SheetDescription>{teamText('scopeHelp')}</SheetDescription>
        </SheetHeader>
        {open ? (
          <TerminalTeamContent
            tabId={tabId}
            paneKey={paneKey}
            worktreeId={worktreeId}
            onOpened={() => setOpen(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function TerminalTeamContent(props: {
  onOpened: () => void
  tabId: string
  paneKey: string
  worktreeId: string
}): React.JSX.Element {
  const { target, context } = useTeamPaneTarget(props.tabId, props.paneKey, props.worktreeId)
  const teams = useAgentTeams(target, context)
  const runs = useTeamRuns(target, context, teams.status === 'supported')
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 scrollbar-sleek">
      {teams.status === 'supported' ? (
        <TeamSessionPanel
          teams={teams.catalog.teams}
          controller={runs}
          afterOpenTerminal={props.onOpened}
        />
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {teams.error ?? teamText(teams.status === 'loading' ? 'loading' : 'unavailable')}
          </p>
          <Button size="sm" variant="outline" onClick={() => void teams.refresh()}>
            {teamText('retry')}
          </Button>
        </div>
      )}
    </div>
  )
}
