import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Repo } from '../../../shared/repo-types'
import type { AgentResourceCollection } from '@/components/settings/agent-resource-files'
import { translate } from '@/i18n/i18n'
import { joinPath } from '@/lib/path'
import { captureDirectSshMutationExpectation } from '@/lib/ssh-mutation-expectation'
import { listAgentResourceFiles } from '@/runtime/agent-resource-runtime'
import { writeRuntimeFile } from '@/runtime/runtime-file-client'
import {
  buildAgentResourceRoute,
  getAgentResourceRepoKey,
  readAgentResourceRouteFile,
  type AgentResourceHostSetup
} from '@/runtime/agent-resource-route'
import { useAppStore } from '@/store'
import { getProjectHostSetupProjectionFromState } from '@/store/selectors'

const EMPTY_COLLECTION: AgentResourceCollection = { files: [], total: 0, truncated: false }

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function useAgentResources(
  repo: Repo | null,
  worktreeId: string | null,
  setup: AgentResourceHostSetup | null,
  excludePaths: readonly string[] = [],
  enabled = true
) {
  const settings = useAppStore((state) => state.settings)
  const repos = useAppStore((state) => state.repos)
  const worktreesByRepo = useAppStore((state) => state.worktreesByRepo)
  const detectedWorktreesByRepo = useAppStore((state) => state.detectedWorktreesByRepo)
  const routeState = useMemo(
    () => ({ settings, repos, worktreesByRepo, detectedWorktreesByRepo }),
    [detectedWorktreesByRepo, repos, settings, worktreesByRepo]
  )
  const route = useMemo(
    () => buildAgentResourceRoute(routeState, repo, worktreeId, setup),
    [repo, routeState, setup, worktreeId]
  )
  const routeKey = route?.key ?? 'unresolved'
  const routeRef = useRef(route)
  routeRef.current = route
  const routeKeyRef = useRef(routeKey)
  routeKeyRef.current = routeKey
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const excludePathsKey = JSON.stringify(excludePaths)
  const excludePathsRef = useRef(excludePaths)
  excludePathsRef.current = excludePaths
  const selectedPathRef = useRef<string | null>(null)
  const listSequence = useRef(0)
  const readSequence = useRef(0)
  const saveSequence = useRef(0)
  const listAbortRef = useRef<AbortController | null>(null)
  const [collection, setCollection] = useState(EMPTY_COLLECTION)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [originalContent, setOriginalContent] = useState<string | null>(null)
  const [isBinary, setIsBinary] = useState(false)
  const [listing, setListing] = useState(false)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = originalContent !== null && content !== originalContent
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const previousRouteKeyRef = useRef<string | null>(null)

  const clearEditor = useCallback((): void => {
    readSequence.current += 1
    selectedPathRef.current = null
    setSelectedPath(null)
    setContent('')
    setOriginalContent(null)
    setIsBinary(false)
    setReading(false)
  }, [])

  const loadFile = useCallback(async (relativePath: string): Promise<void> => {
    const operationRoute = routeRef.current
    if (!operationRoute || !enabledRef.current) {
      return
    }
    const operationKey = operationRoute.key
    const sequence = ++readSequence.current
    selectedPathRef.current = relativePath
    setSelectedPath(relativePath)
    setContent('')
    setOriginalContent(null)
    setIsBinary(false)
    setReading(true)
    setError(null)
    try {
      const result = await readAgentResourceRouteFile(operationRoute, relativePath)
      if (
        routeKeyRef.current === operationKey &&
        readSequence.current === sequence &&
        selectedPathRef.current === relativePath
      ) {
        setIsBinary(result.isBinary)
        setContent(result.isBinary ? '' : result.content)
        setOriginalContent(result.isBinary ? null : result.content)
      }
    } catch (nextError) {
      if (routeKeyRef.current === operationKey && readSequence.current === sequence) {
        setError(errorMessage(nextError))
      }
    } finally {
      if (routeKeyRef.current === operationKey && readSequence.current === sequence) {
        setReading(false)
      }
    }
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    const operationRoute = routeRef.current
    if (!operationRoute || !enabledRef.current) {
      setListing(false)
      return
    }
    listAbortRef.current?.abort()
    const abortController = new AbortController()
    listAbortRef.current = abortController
    const operationKey = operationRoute.key
    const sequence = ++listSequence.current
    setListing(true)
    setError(null)
    try {
      const next = await listAgentResourceFiles(
        operationRoute.context,
        operationRoute.repo.path,
        abortController.signal,
        excludePathsRef.current
      )
      if (routeKeyRef.current !== operationKey || listSequence.current !== sequence) {
        return
      }
      setCollection(next)
      const previousPath = selectedPathRef.current
      const nextPath = next.files.some((file) => file.path === previousPath)
        ? previousPath
        : (next.files[0]?.path ?? null)
      if (nextPath) {
        await loadFile(nextPath)
      } else {
        clearEditor()
      }
    } catch (nextError) {
      if (
        !isAbortError(nextError) &&
        routeKeyRef.current === operationKey &&
        listSequence.current === sequence
      ) {
        setCollection(EMPTY_COLLECTION)
        clearEditor()
        setError(errorMessage(nextError))
      }
    } finally {
      if (routeKeyRef.current === operationKey && listSequence.current === sequence) {
        setListing(false)
      }
    }
  }, [clearEditor, loadFile])

  useEffect(() => {
    const routeChanged = previousRouteKeyRef.current !== routeKey
    previousRouteKeyRef.current = routeKey
    listSequence.current += 1
    readSequence.current += 1
    saveSequence.current += 1
    listAbortRef.current?.abort()
    setListing(false)
    setSaving(false)
    if (routeChanged) {
      setCollection(EMPTY_COLLECTION)
      clearEditor()
      setError(null)
    }
    if (routeRef.current && enabledRef.current && (routeChanged || !dirtyRef.current)) {
      void refresh()
    }
    return () => {
      listSequence.current += 1
      readSequence.current += 1
      saveSequence.current += 1
      listAbortRef.current?.abort()
    }
  }, [clearEditor, enabled, excludePathsKey, refresh, routeKey])

  const save = useCallback(async (): Promise<void> => {
    const operationRoute = routeRef.current
    const relativePath = selectedPathRef.current
    if (
      !operationRoute ||
      !relativePath ||
      originalContent === null ||
      content === originalContent
    ) {
      return
    }
    if (!enabledRef.current) {
      throw new Error(
        translate(
          'auto.hooks.useAgentResources.hostUnavailable',
          'The selected project host is unavailable. Reconnect it before saving.'
        )
      )
    }
    const operationKey = operationRoute.key
    const sequence = ++saveSequence.current
    setSaving(true)
    setError(null)
    try {
      const state = useAppStore.getState()
      const currentRepo = state.repos.find(
        (candidate) => getAgentResourceRepoKey(candidate) === operationRoute.repoKey
      )
      const currentSetup = getProjectHostSetupProjectionFromState(state).setups.find(
        (candidate) => candidate.id === operationRoute.setupId
      )
      const currentRoute = buildAgentResourceRoute(
        state,
        currentRepo ?? null,
        operationRoute.context.worktreeId ?? null,
        currentSetup ?? null
      )
      if (!currentRoute || currentRoute.key !== operationKey) {
        throw new Error(
          translate(
            'auto.hooks.useAgentResources.hostChanged',
            'The project host changed. Reopen the file before saving.'
          )
        )
      }
      const sshTargetId = currentRoute.context.expectedSshTargetId
      const mutationContext = sshTargetId
        ? {
            ...currentRoute.context,
            ...captureDirectSshMutationExpectation(
              state,
              sshTargetId,
              currentRoute.context.settings?.activeRuntimeEnvironmentId
            )
          }
        : currentRoute.context
      const currentFile = await readAgentResourceRouteFile(
        { ...currentRoute, context: mutationContext },
        relativePath
      )
      if (currentFile.isBinary || currentFile.content !== originalContent) {
        throw new Error(
          translate(
            'auto.hooks.useAgentResources.fileChanged',
            'This file changed on disk. Reload it before saving your edits.'
          )
        )
      }
      await writeRuntimeFile(
        mutationContext,
        joinPath(currentRoute.repo.path, relativePath),
        content
      )
      if (
        routeKeyRef.current === operationKey &&
        saveSequence.current === sequence &&
        selectedPathRef.current === relativePath
      ) {
        setOriginalContent(content)
      }
    } catch (nextError) {
      if (routeKeyRef.current === operationKey && saveSequence.current === sequence) {
        setError(errorMessage(nextError))
      }
      throw nextError
    } finally {
      if (routeKeyRef.current === operationKey && saveSequence.current === sequence) {
        setSaving(false)
      }
    }
  }, [content, originalContent])

  const reset = useCallback((): void => setContent(originalContent ?? ''), [originalContent])
  return {
    collection,
    content,
    dirty,
    error,
    isBinary,
    loaded: originalContent !== null,
    listing,
    reading,
    routeResolved: Boolean(route) && enabled,
    saving,
    selectedFile: collection.files.find((file) => file.path === selectedPath) ?? null,
    selectedPath,
    loadFile,
    refresh,
    reset,
    save,
    setContent
  }
}

export type AgentResourcesController = ReturnType<typeof useAgentResources>
