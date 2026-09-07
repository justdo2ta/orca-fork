import type { OrchestrationPlaybookTemplate } from './orchestration-playbook-types'

export const BUILT_IN_ORCHESTRATION_PLAYBOOKS = [
  {
    id: 'builtin-safe-feature-delivery',
    name: 'Codex 주도 — 안전한 기능 개발',
    description: 'Codex가 구현과 통합을 맡고 Claude와 Grok이 병렬 읽기 전용 검토를 수행합니다.',
    revision: 1,
    origin: 'built-in',
    sourceTemplateId: null,
    createdAt: null,
    updatedAt: null,
    policy: {
      schemaVersion: 1,
      activation: 'adaptive',
      coordinator: {
        agent: 'codex',
        modelPolicy: 'account-default',
        effort: 'default',
        canWrite: true
      },
      workers: [
        {
          agent: 'claude',
          role: '아키텍처, 계약, 정확성 및 회귀 위험을 검토합니다.',
          required: false,
          access: 'read-only',
          pathRules: [],
          capabilities: ['아키텍처', '계약', '코드 검토']
        },
        {
          agent: 'grok',
          role: 'UI, 시각 품질, 자산 및 사용자 관점의 예외 상황을 검토합니다.',
          required: false,
          access: 'read-only',
          pathRules: [],
          capabilities: ['UI/UX', '시각 검토', '예외 상황']
        }
      ],
      workflow: {
        strategy: 'adaptive',
        maxParallel: 2,
        stages: [
          { id: 'plan', name: '계획', agent: 'codex', mode: 'plan', dependsOn: [] },
          {
            id: 'architecture-review',
            name: '아키텍처 검토',
            agent: 'claude',
            mode: 'review',
            dependsOn: ['plan']
          },
          {
            id: 'experience-review',
            name: '사용자 경험 검토',
            agent: 'grok',
            mode: 'review',
            dependsOn: ['plan']
          },
          {
            id: 'implement',
            name: '구현 및 테스트',
            agent: 'codex',
            mode: 'implementation',
            dependsOn: ['architecture-review', 'experience-review']
          },
          {
            id: 'verify',
            name: '최종 검증',
            agent: 'codex',
            mode: 'verification',
            dependsOn: ['implement']
          }
        ]
      },
      ownership: {
        oneWriterPerFile: true,
        overlapPolicy: 'block',
        transferRequiresHandoff: true
      },
      gates: {
        beforeWrite: false,
        beforeMergeOrRelease: true,
        onPolicyConflict: 'decision-gate'
      },
      fallback: {
        enabled: false,
        approval: 'manual',
        order: ['claude', 'grok'],
        triggers: ['rate-limit', 'confirmed-exit']
      },
      promptGuidance:
        '검토가 실질적으로 위험을 줄일 때만 서브 에이전트를 사용합니다. Codex만 파일을 작성합니다.'
    }
  },
  {
    id: 'builtin-parallel-sprint',
    name: 'Codex 주도 — 병렬 스프린트',
    description:
      'Codex가 작업 경계를 정하고 Claude와 Grok이 격리된 영역을 구현한 뒤 Codex가 통합합니다.',
    revision: 1,
    origin: 'built-in',
    sourceTemplateId: null,
    createdAt: null,
    updatedAt: null,
    policy: {
      schemaVersion: 1,
      activation: 'always',
      coordinator: {
        agent: 'codex',
        modelPolicy: 'account-default',
        effort: 'high',
        canWrite: true
      },
      workers: [
        {
          agent: 'claude',
          role: '격리된 하위 워크트리에서 아키텍처, 백엔드 및 계약 작업을 구현합니다.',
          required: true,
          access: 'write',
          pathRules: ['src/main/**', 'src/shared/**'],
          capabilities: ['아키텍처', '백엔드', '계약']
        },
        {
          agent: 'grok',
          role: '격리된 하위 워크트리에서 UI, 시각 요소 및 자산 작업을 구현합니다.',
          required: true,
          access: 'write',
          pathRules: ['src/renderer/**', 'resources/**'],
          capabilities: ['프론트엔드', 'UI/UX', '자산']
        }
      ],
      workflow: {
        strategy: 'dag',
        maxParallel: 2,
        stages: [
          {
            id: 'scope',
            name: '계약 및 소유권 정의',
            agent: 'codex',
            mode: 'plan',
            dependsOn: []
          },
          {
            id: 'backend',
            name: '백엔드 작업',
            agent: 'claude',
            mode: 'implementation',
            dependsOn: ['scope']
          },
          {
            id: 'frontend',
            name: '프론트엔드 작업',
            agent: 'grok',
            mode: 'implementation',
            dependsOn: ['scope']
          },
          {
            id: 'integrate',
            name: '작업 통합',
            agent: 'codex',
            mode: 'integration',
            dependsOn: ['backend', 'frontend']
          },
          {
            id: 'integration-review',
            name: '통합 검토',
            agent: 'claude',
            mode: 'review',
            dependsOn: ['integrate']
          },
          {
            id: 'regression',
            name: '회귀 검증',
            agent: 'codex',
            mode: 'verification',
            dependsOn: ['integration-review']
          }
        ]
      },
      ownership: {
        oneWriterPerFile: true,
        overlapPolicy: 'block',
        transferRequiresHandoff: true
      },
      gates: {
        beforeWrite: true,
        beforeMergeOrRelease: true,
        onPolicyConflict: 'decision-gate'
      },
      fallback: {
        enabled: false,
        approval: 'manual',
        order: ['claude', 'grok'],
        triggers: ['rate-limit', 'confirmed-exit']
      },
      promptGuidance:
        '담당 경로가 겹치면 디스패치를 차단합니다. 각 구현 작업은 별도의 하위 워크트리를 사용합니다.'
    }
  },
  {
    id: 'builtin-release-review-recovery',
    name: 'Codex 주도 — 릴리스 검토 및 복구',
    description:
      'Claude와 Grok이 병렬로 검토하고 Codex가 분류, 수정, 검증 및 대체 실행을 관리합니다.',
    revision: 1,
    origin: 'built-in',
    sourceTemplateId: null,
    createdAt: null,
    updatedAt: null,
    policy: {
      schemaVersion: 1,
      activation: 'manual',
      coordinator: {
        agent: 'codex',
        modelPolicy: 'account-default',
        effort: 'high',
        canWrite: true
      },
      workers: [
        {
          agent: 'claude',
          role: '정확성, 아키텍처, 보안 및 회귀를 읽기 전용으로 검토합니다.',
          required: true,
          access: 'read-only',
          pathRules: [],
          capabilities: ['정확성', '아키텍처', '보안 검토']
        },
        {
          agent: 'grok',
          role: 'UX, 시각 요소, 기기 및 예외 흐름을 읽기 전용으로 검토합니다.',
          required: true,
          access: 'read-only',
          pathRules: [],
          capabilities: ['UI/UX', '시각 검토', '기기 검토']
        }
      ],
      workflow: {
        strategy: 'parallel',
        maxParallel: 2,
        stages: [
          {
            id: 'baseline',
            name: '릴리스 기준선 수집',
            agent: 'codex',
            mode: 'plan',
            dependsOn: []
          },
          {
            id: 'correctness-review',
            name: '정확성 검토',
            agent: 'claude',
            mode: 'review',
            dependsOn: ['baseline']
          },
          {
            id: 'experience-review',
            name: '사용자 경험 검토',
            agent: 'grok',
            mode: 'review',
            dependsOn: ['baseline']
          },
          {
            id: 'triage-fix',
            name: '문제 분류 및 수정',
            agent: 'codex',
            mode: 'implementation',
            dependsOn: ['correctness-review', 'experience-review']
          },
          {
            id: 'release-check',
            name: '릴리스 검증',
            agent: 'codex',
            mode: 'verification',
            dependsOn: ['triage-fix']
          }
        ]
      },
      ownership: {
        oneWriterPerFile: true,
        overlapPolicy: 'block',
        transferRequiresHandoff: true
      },
      gates: {
        beforeWrite: false,
        beforeMergeOrRelease: true,
        onPolicyConflict: 'decision-gate'
      },
      fallback: {
        enabled: true,
        approval: 'manual',
        order: ['claude', 'grok'],
        triggers: ['rate-limit', 'confirmed-exit']
      },
      promptGuidance:
        '무응답, 시간 초과 또는 확인 불가능 상태만으로 대체 실행을 시작하지 않습니다. 인계 전에 전체 실행 스냅샷을 보존합니다.'
    }
  }
] satisfies OrchestrationPlaybookTemplate[]
