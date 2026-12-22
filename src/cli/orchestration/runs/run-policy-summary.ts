export type RunPolicySummary = {
  playbookName: string
  playbookRevision: number
  source: 'explicit' | 'project' | 'global'
  scope: { kind: 'global' } | { kind: 'project'; projectId: string }
}

export type RunPolicyUnreadableSummary = {
  playbookName: string
  playbookRevision: number
  errorCode: 'policy_unreadable'
  error: string
}

/** 이전 호스트는 이 필드들을 보내지 않는다. */
export type RunPolicyResult = {
  policySnapshot?: RunPolicySummary | null
  policyUnreadable?: RunPolicyUnreadableSummary | null
}

export function formatRunPolicySummary(
  snapshot: RunPolicySummary | null | undefined,
  unreadable?: RunPolicyUnreadableSummary | null
): string {
  if (unreadable) {
    return `Policy: unreadable · ${unreadable.playbookName} · revision ${unreadable.playbookRevision}\n${unreadable.errorCode}: ${unreadable.error}`
  }
  if (!snapshot) {
    return 'Policy: none (no immutable playbook snapshot)'
  }
  const scope = snapshot.scope.kind === 'global' ? 'Global' : `Project ${snapshot.scope.projectId}`
  return `Policy: ${snapshot.playbookName} · revision ${snapshot.playbookRevision} · ${snapshot.source} · ${scope}`
}

/** 읽지 못한 정책은 어떤 출력에서도 숨기지 않는다. */
export function withUnreadablePolicy(text: string, result: RunPolicyResult): string {
  return result.policyUnreadable
    ? `${text}\n\n${formatRunPolicySummary(null, result.policyUnreadable)}`
    : text
}

/** 기본(간략) 출력에 싣는 정책 필드. 정책이 없으면 아무것도 더하지 않는다. */
export function runPolicyFields(result: RunPolicyResult): { policy?: string } {
  return result.policySnapshot || result.policyUnreadable
    ? { policy: formatRunPolicySummary(result.policySnapshot, result.policyUnreadable) }
    : {}
}
