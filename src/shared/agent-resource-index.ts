import { z } from 'zod'

export const AgentResourceKindSchema = z.enum([
  'instructions',
  'skill',
  'mcp',
  'prompt',
  'agent-config',
  'other'
])
export type AgentResourceKind = z.infer<typeof AgentResourceKindSchema>

export const AgentResourceAvailabilitySchema = z.enum([
  'available',
  'missing',
  'unverifiable',
  'invalid'
])
export type AgentResourceAvailability = z.infer<typeof AgentResourceAvailabilitySchema>

export const AgentResourceEvidenceSchema = z.enum([
  'filesystem',
  'skill-discovery',
  'mcp-config',
  'last-known'
])

const ContentHashSchema = z.string().regex(/^[a-f0-9]{64}$/)
const RelativeResourcePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isSafeAgentResourceRelativePath, 'Resource paths must be relative and cannot traverse.')

export const AgentResourceDescriptorSchema = z
  .object({
    id: z.string().trim().min(1).max(1_024),
    logicalKey: z.string().trim().min(1).max(512),
    kind: AgentResourceKindSchema,
    scope: z.enum(['global', 'project']),
    projectId: z.string().trim().min(1).max(512).nullable(),
    executionHostId: z.string().trim().min(1).max(512),
    provider: z.string().trim().min(1).max(128).nullable(),
    displayName: z.string().trim().min(1).max(512),
    sourceHint: z.string().trim().min(1).max(512),
    relativePath: RelativeResourcePathSchema,
    contentHash: ContentHashSchema.nullable(),
    modifiedAt: z.number().finite().nonnegative().nullable(),
    availability: AgentResourceAvailabilitySchema,
    evidence: AgentResourceEvidenceSchema
  })
  .superRefine((descriptor, context) => {
    const projectMatchesScope =
      (descriptor.scope === 'global' && descriptor.projectId === null) ||
      (descriptor.scope === 'project' && descriptor.projectId !== null)
    if (!projectMatchesScope) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['projectId'],
        message: 'projectId must be present only for project-scoped resources.'
      })
    }
  })
export type AgentResourceDescriptor = z.infer<typeof AgentResourceDescriptorSchema>

export const AgentResourceSelectorResolutionSchema = z
  .object({
    stageId: z.string().trim().min(1).max(80),
    bindingId: z.string().trim().min(1).max(80),
    status: z.enum(['resolved', 'missing', 'unverifiable', 'ambiguous', 'invalid']),
    matches: z.array(AgentResourceDescriptorSchema).max(100)
  })
  .superRefine((resolution, context) => {
    if (
      resolution.status === 'resolved' &&
      (resolution.matches.length !== 1 || resolution.matches[0]!.availability !== 'available')
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['matches'],
        message: 'A resolved selector must contain exactly one available resource.'
      })
    }
    if (resolution.status === 'ambiguous' && resolution.matches.length < 2) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['matches'],
        message: 'An ambiguous selector must contain at least two resources.'
      })
    }
  })
export type AgentResourceSelectorResolution = z.infer<typeof AgentResourceSelectorResolutionSchema>

export function isSafeAgentResourceRelativePath(value: string): boolean {
  return !(
    /^[\\/]/.test(value) ||
    /^[A-Za-z]:[\\/]/.test(value) ||
    value.split(/[\\/]/).some((segment) => segment === '..')
  )
}

export function buildAgentResourceDescriptorId(params: {
  executionHostId: string
  scope: 'global' | 'project'
  projectId: string | null
  provider: string | null
  sourceIdentity: string
}): string {
  const executionHostId = params.executionHostId.trim()
  const sourceIdentity = params.sourceIdentity
    .trim()
    .replaceAll('\\', '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/$/, '')
  const projectIdentity = params.scope === 'project' ? (params.projectId?.trim() ?? null) : null
  if (!executionHostId) {
    throw new Error('Resource IDs require an execution host ID.')
  }
  if (!sourceIdentity) {
    throw new Error('Resource IDs require a source identity.')
  }
  if (params.scope === 'project' && !params.projectId?.trim()) {
    throw new Error('Project resource IDs require a project ID.')
  }
  if (params.scope === 'global' && params.projectId !== null) {
    throw new Error('Global resource IDs cannot include a project ID.')
  }
  return [
    executionHostId,
    params.scope,
    projectIdentity ?? '-',
    params.provider?.trim() || '-',
    sourceIdentity
  ]
    .map(encodeURIComponent)
    .join(':')
}

export const AgentResourceContentHashSchema = ContentHashSchema
export const AgentResourceRelativePathSchema = RelativeResourcePathSchema
