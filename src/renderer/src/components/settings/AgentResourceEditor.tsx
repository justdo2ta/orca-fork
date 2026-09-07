import { LoaderCircle, RotateCcw, Save } from 'lucide-react'
import type { AgentResourcesController } from '@/hooks/useAgentResources'
import { Button } from '../ui/button'
import { Textarea } from '../ui/textarea'
import { SettingsBadge } from './SettingsFormControls'
import { getAgentResourceCategoryLabel } from './AgentResourceFileList'
import { translate } from '@/i18n/i18n'
import {
  getAgentResourceSaveAriaShortcut,
  getAgentResourceSaveShortcutLabel,
  isAgentResourceSaveShortcut
} from './agent-resource-editor-shortcut'

type Props = {
  controller: AgentResourcesController
  onReset: () => void
  onSave: () => void
}

export function AgentResourceEditor({ controller, onReset, onSave }: Props): React.JSX.Element {
  const selected = controller.selectedFile
  if (!selected) {
    return (
      <div className="flex min-h-80 items-center justify-center rounded-lg border border-dashed border-border text-center text-sm text-muted-foreground">
        {translate(
          'auto.components.settings.AgentResourceEditor.selectFile',
          'Select a detected AI resource file to view or edit it.'
        )}
      </div>
    )
  }

  const interactionBlocked =
    controller.listing || controller.reading || controller.saving || !controller.routeResolved
  const saveShortcutLabel = getAgentResourceSaveShortcutLabel()

  return (
    <section
      aria-busy={controller.listing || controller.reading || controller.saving}
      className="space-y-3 rounded-lg border border-border/70 bg-background/50 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-all font-mono text-xs font-semibold text-foreground">
              {selected.path}
            </h3>
            <SettingsBadge>{getAgentResourceCategoryLabel(selected.category)}</SettingsBadge>
            {controller.dirty ? (
              <SettingsBadge tone="accent">
                {translate('auto.components.settings.AgentResourceEditor.unsaved', 'Unsaved')}
              </SettingsBadge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {translate(
              'auto.components.settings.AgentResourceEditor.saveScope',
              'Saves directly to this project path on the selected host.'
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!controller.dirty || interactionBlocked}
            onClick={onReset}
          >
            <RotateCcw />
            {translate('auto.components.settings.AgentResourceEditor.reset', 'Reset')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!controller.dirty || interactionBlocked}
            onClick={onSave}
          >
            {controller.saving ? <LoaderCircle className="animate-spin" /> : <Save />}
            {controller.saving
              ? translate('auto.components.settings.AgentResourceEditor.saving', 'Saving…')
              : translate('auto.components.settings.AgentResourceEditor.save', 'Save file')}
            {!controller.saving ? (
              <kbd className="ml-1 rounded border border-border/70 bg-background/60 px-1 py-0.5 text-[10px] font-normal text-muted-foreground">
                {saveShortcutLabel}
              </kbd>
            ) : null}
          </Button>
        </div>
      </div>

      {controller.reading ? (
        <div className="flex min-h-80 items-center justify-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          {translate('auto.components.settings.AgentResourceEditor.loading', 'Loading file…')}
        </div>
      ) : controller.isBinary ? (
        <div className="flex min-h-80 items-center justify-center rounded-md bg-muted/30 px-6 text-center text-sm text-muted-foreground">
          {translate(
            'auto.components.settings.AgentResourceEditor.binary',
            'This detected resource is binary and cannot be edited here.'
          )}
        </div>
      ) : !controller.loaded ? (
        <div className="flex min-h-80 items-center justify-center rounded-md bg-muted/30 px-6 text-center text-sm text-muted-foreground">
          {translate(
            'auto.components.settings.AgentResourceEditor.unavailable',
            'This file could not be loaded. Refresh the inventory or select it again.'
          )}
        </div>
      ) : (
        <Textarea
          value={controller.content}
          disabled={controller.listing || controller.saving || !controller.routeResolved}
          onChange={(event) => controller.setContent(event.target.value)}
          onKeyDown={(event) => {
            if (isAgentResourceSaveShortcut(event)) {
              event.preventDefault()
              if (controller.dirty && !interactionBlocked) {
                onSave()
              }
            }
          }}
          spellCheck={false}
          aria-label={translate(
            'auto.components.settings.AgentResourceEditor.contentLabel',
            'Agent resource file content'
          )}
          aria-keyshortcuts={getAgentResourceSaveAriaShortcut()}
          className="min-h-[30rem] resize-y whitespace-pre font-mono text-xs leading-5"
        />
      )}
    </section>
  )
}
