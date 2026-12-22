import { useState } from 'react'

export function useAgentResourceDraftState() {
  const [hasUnsavedAgentResourceChanges, setHasUnsavedAgentResourceChanges] = useState(false)
  const [agentResourceDiscardSignal, setAgentResourceDiscardSignal] = useState(0)
  return {
    hasUnsavedAgentResourceChanges,
    setHasUnsavedAgentResourceChanges,
    agentResourceDiscardSignal,
    setAgentResourceDiscardSignal
  }
}
