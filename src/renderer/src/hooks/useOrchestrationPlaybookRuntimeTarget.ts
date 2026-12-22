import { useEffect, useMemo, useState } from 'react'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'

export type OrchestrationPlaybookHostOption = {
  key: string
  name: string | null
  target: RuntimeClientTarget
}

const LOCAL_HOST_KEY = 'local'

function environmentHostKey(environmentId: string): string {
  return `environment:${environmentId}`
}

export function useOrchestrationPlaybookRuntimeTarget() {
  const runtimeState = useAppStoreFields(
    ['settings', 'runtimeEnvironmentCatalogSettled', 'runtimeEnvironments'],
    useShallow((state) => ({
      activeRuntimeEnvironmentId: state.settings?.activeRuntimeEnvironmentId ?? null,
      catalogSettled: state.runtimeEnvironmentCatalogSettled,
      environments: state.runtimeEnvironments
    }))
  )
  const options = useMemo<OrchestrationPlaybookHostOption[]>(
    () => [
      { key: LOCAL_HOST_KEY, name: null, target: { kind: 'local' } },
      ...runtimeState.environments.map((environment) => ({
        key: environmentHostKey(environment.id),
        name: environment.name,
        target: { kind: 'environment' as const, environmentId: environment.id }
      }))
    ],
    [runtimeState.environments]
  )
  const preferredKey = runtimeState.activeRuntimeEnvironmentId
    ? environmentHostKey(runtimeState.activeRuntimeEnvironmentId)
    : LOCAL_HOST_KEY
  const [selectedKey, setSelectedKey] = useState(preferredKey)
  const selected = options.find((option) => option.key === selectedKey)

  useEffect(() => {
    if (runtimeState.catalogSettled && !selected) {
      setSelectedKey(LOCAL_HOST_KEY)
    }
  }, [runtimeState.catalogSettled, selected])

  return {
    options,
    selectedKey,
    setSelectedKey,
    target: selected?.target ?? null,
    resolved: Boolean(selected)
  }
}
