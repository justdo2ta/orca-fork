import { useCallback, useEffect, useRef, useState } from 'react'
import {
  activateOrchestrationPlaybook,
  activateOrchestrationPlaybookV2,
  cloneOrchestrationTemplate,
  deactivateOrchestrationPlaybook,
  deactivateOrchestrationPlaybookV2,
  deleteOrchestrationPlaybook,
  deleteOrchestrationPlaybookV2,
  getOrchestrationPlaybookSupport,
  listOrchestrationPlaybooks,
  previewOrchestrationPlaybook,
  promoteOrchestrationPlaybookV2,
  resolveOrchestrationPlaybook,
  saveOrchestrationPlaybook,
  saveOrchestrationPlaybookV2,
  type OrchestrationPlaybookCatalog,
  type OrchestrationPlaybookPreview,
  type OrchestrationPlaybookSaveInput
} from '@/runtime/orchestration-playbook-client'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  EffectiveOrchestrationPlaybookAny,
  OrchestrationPlaybook,
  OrchestrationPlaybookScope,
  OrchestrationPlaybookV2,
  UnreadableOrchestrationPlaybook
} from '../../../shared/orchestration-playbook-types'

export type OrchestrationPlaybookAvailability =
  | 'resolving'
  | 'loading'
  | 'supported'
  | 'unsupported'
  | 'error'

const EMPTY_CATALOG: OrchestrationPlaybookCatalog = {
  builtIn: [],
  saved: [],
  unreadable: [],
  assignments: [],
  savedV2: [],
  unreadableV2: [],
  assignmentsV2: []
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function runtimeTargetKey(target: RuntimeClientTarget | null): string {
  if (!target) {
    return 'unresolved'
  }
  return target.kind === 'local' ? 'local' : `environment:${target.environmentId}`
}

export function useOrchestrationPlaybooks(target: RuntimeClientTarget | null) {
  const targetKey = runtimeTargetKey(target)
  const targetRef = useRef(target)
  targetRef.current = target
  const targetKeyRef = useRef(targetKey)
  targetKeyRef.current = targetKey
  const requestSequence = useRef(0)
  const previewSequence = useRef(0)
  const resolveSequence = useRef(0)
  const activitySequence = useRef(0)
  const availabilityRef = useRef<OrchestrationPlaybookAvailability>('resolving')
  const [availability, setAvailabilityState] =
    useState<OrchestrationPlaybookAvailability>('resolving')
  const [supportsPolicyV2, setSupportsPolicyV2] = useState(false)
  const [catalog, setCatalog] = useState<OrchestrationPlaybookCatalog>(EMPTY_CATALOG)
  const [preview, setPreview] = useState<OrchestrationPlaybookPreview | null>(null)
  const [effective, setEffective] = useState<EffectiveOrchestrationPlaybookAny | null>(null)
  const [effectiveError, setEffectiveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setAvailability = useCallback((next: OrchestrationPlaybookAvailability): void => {
    availabilityRef.current = next
    setAvailabilityState(next)
  }, [])

  const refresh = useCallback(
    async (
      options: { preserveEditor?: boolean; throwOnError?: boolean } = {}
    ): Promise<OrchestrationPlaybookCatalog | null> => {
      const resolvedTarget = targetRef.current
      if (!resolvedTarget) {
        setAvailability('resolving')
        return null
      }
      const operationTargetKey = targetKey
      const sequence = ++requestSequence.current
      if (!options.preserveEditor || availabilityRef.current !== 'supported') {
        setAvailability('loading')
      }
      setError(null)
      try {
        if (!options.preserveEditor) {
          const support = await getOrchestrationPlaybookSupport(resolvedTarget)
          if (targetKeyRef.current !== operationTargetKey || requestSequence.current !== sequence) {
            return null
          }
          setSupportsPolicyV2(support.policyV2)
          if (!support.playbooks) {
            if (
              targetKeyRef.current === operationTargetKey &&
              requestSequence.current === sequence
            ) {
              setAvailability('unsupported')
              setCatalog(EMPTY_CATALOG)
            }
            return null
          }
        }
        const nextCatalog = await listOrchestrationPlaybooks(resolvedTarget)
        if (targetKeyRef.current === operationTargetKey && requestSequence.current === sequence) {
          setCatalog(nextCatalog)
          setAvailability('supported')
          return nextCatalog
        }
        return null
      } catch (nextError) {
        const operationIsCurrent =
          targetKeyRef.current === operationTargetKey && requestSequence.current === sequence
        if (operationIsCurrent) {
          if (!options.preserveEditor) {
            setAvailability('error')
          }
          setError(errorMessage(nextError))
          if (options.throwOnError) {
            throw nextError
          }
        }
        return null
      }
    },
    [setAvailability, targetKey]
  )

  useEffect(() => {
    requestSequence.current += 1
    previewSequence.current += 1
    resolveSequence.current += 1
    activitySequence.current += 1
    setCatalog(EMPTY_CATALOG)
    setSupportsPolicyV2(false)
    setPreview(null)
    setEffective(null)
    setEffectiveError(null)
    setError(null)
    setBusy(false)
    void refresh()
    return () => {
      requestSequence.current += 1
      previewSequence.current += 1
      resolveSequence.current += 1
      activitySequence.current += 1
    }
  }, [refresh, targetKey])

  const mutate = useCallback(
    async <T>(operation: () => Promise<T>): Promise<T> => {
      const operationTargetKey = targetKey
      const activity = ++activitySequence.current
      previewSequence.current += 1
      setBusy(true)
      setPreview(null)
      setError(null)
      try {
        const result = await operation()
        if (targetKeyRef.current === operationTargetKey) {
          await refresh({ preserveEditor: true })
        }
        return result
      } catch (nextError) {
        if (targetKeyRef.current === operationTargetKey) {
          setError(errorMessage(nextError))
        }
        throw nextError
      } finally {
        if (targetKeyRef.current === operationTargetKey && activitySequence.current === activity) {
          setBusy(false)
        }
      }
    },
    [refresh, targetKey]
  )

  const requireTarget = (): RuntimeClientTarget => {
    if (!targetRef.current) {
      throw new Error('Runtime target is not resolved.')
    }
    return targetRef.current
  }

  const loadPreview = async (id: string): Promise<OrchestrationPlaybookPreview> => {
    const resolvedTarget = requireTarget()
    const operationTargetKey = targetKey
    const sequence = ++previewSequence.current
    const activity = ++activitySequence.current
    setBusy(true)
    setError(null)
    try {
      const result = await previewOrchestrationPlaybook(resolvedTarget, id)
      if (targetKeyRef.current === operationTargetKey && previewSequence.current === sequence) {
        setPreview(result)
      }
      return result
    } catch (nextError) {
      if (targetKeyRef.current === operationTargetKey && previewSequence.current === sequence) {
        setError(errorMessage(nextError))
      }
      throw nextError
    } finally {
      if (targetKeyRef.current === operationTargetKey && activitySequence.current === activity) {
        setBusy(false)
      }
    }
  }

  const resolve = useCallback(
    async (scope: OrchestrationPlaybookScope): Promise<void> => {
      const resolvedTarget = targetRef.current
      if (!resolvedTarget) {
        return
      }
      const operationTargetKey = targetKey
      const sequence = ++resolveSequence.current
      setEffective(null)
      setEffectiveError(null)
      try {
        const result = await resolveOrchestrationPlaybook(
          resolvedTarget,
          scope.kind === 'project' ? scope.projectId : undefined
        )
        if (targetKeyRef.current === operationTargetKey && resolveSequence.current === sequence) {
          setEffective(result)
        }
      } catch (nextError) {
        if (targetKeyRef.current === operationTargetKey && resolveSequence.current === sequence) {
          setEffective(null)
          setEffectiveError(errorMessage(nextError))
        }
      }
    },
    [targetKey]
  )

  return {
    availability,
    supportsPolicyV2,
    busy,
    catalog,
    effective,
    effectiveError,
    error,
    preview,
    targetKey,
    refresh,
    resolve,
    cloneTemplate: (templateId: string) =>
      mutate(() => cloneOrchestrationTemplate(requireTarget(), templateId)),
    save: (input: OrchestrationPlaybookSaveInput) =>
      mutate(() => saveOrchestrationPlaybook(requireTarget(), input)),
    saveV2: (input: Parameters<typeof saveOrchestrationPlaybookV2>[1]) =>
      mutate(() => saveOrchestrationPlaybookV2(requireTarget(), input)),
    promoteV2: (playbook: Pick<OrchestrationPlaybook, 'id' | 'revision'>) =>
      mutate(() => promoteOrchestrationPlaybookV2(requireTarget(), playbook)),
    remove: (playbook: Pick<OrchestrationPlaybook, 'id' | 'revision'>) =>
      mutate(() => deleteOrchestrationPlaybook(requireTarget(), playbook)),
    removeV2: (playbook: Pick<OrchestrationPlaybookV2, 'id' | 'revision'>) =>
      mutate(() => deleteOrchestrationPlaybookV2(requireTarget(), playbook)),
    activate: (playbook: OrchestrationPlaybook, scope: OrchestrationPlaybookScope) =>
      mutate(() => activateOrchestrationPlaybook(requireTarget(), playbook, scope)),
    activateV2: (playbook: OrchestrationPlaybookV2, scope: OrchestrationPlaybookScope) =>
      mutate(() => activateOrchestrationPlaybookV2(requireTarget(), playbook, scope)),
    deactivate: (scope: OrchestrationPlaybookScope) =>
      mutate(() => deactivateOrchestrationPlaybook(requireTarget(), scope)),
    deactivateV2: (scope: OrchestrationPlaybookScope) =>
      mutate(() => deactivateOrchestrationPlaybookV2(requireTarget(), scope)),
    deactivateMany: (scopes: readonly OrchestrationPlaybookScope[]) =>
      mutate(async () => {
        const resolvedTarget = requireTarget()
        for (const scope of scopes) {
          await deactivateOrchestrationPlaybook(resolvedTarget, scope)
        }
      }),
    deactivateManyV2: (scopes: readonly OrchestrationPlaybookScope[]) =>
      mutate(async () => {
        const resolvedTarget = requireTarget()
        for (const scope of scopes) {
          await deactivateOrchestrationPlaybookV2(resolvedTarget, scope)
        }
      }),
    removeUnreadable: (playbook: UnreadableOrchestrationPlaybook) =>
      mutate(() => deleteOrchestrationPlaybook(requireTarget(), playbook)),
    removeUnreadableV2: (playbook: UnreadableOrchestrationPlaybook) =>
      mutate(() => deleteOrchestrationPlaybookV2(requireTarget(), playbook)),
    loadPreview,
    clearPreview: () => {
      previewSequence.current += 1
      setPreview(null)
    }
  }
}

export type OrchestrationPlaybooksController = ReturnType<typeof useOrchestrationPlaybooks>
