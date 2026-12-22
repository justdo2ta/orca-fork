import { requiringOrcadFeature } from '../startup/orcad-readiness'
import { AGENT_TEAM_METHODS } from './agent-teams'
import { ORCHESTRATION_PLAYBOOK_METHODS } from './orchestration-playbooks'

/** 팀과 플레이북도 시작 때 복원되는 오케스트레이션 DB를 읽는다. */
export const AGENT_ORCHESTRATION_METHODS = requiringOrcadFeature('orchestration', [
  ...AGENT_TEAM_METHODS,
  ...ORCHESTRATION_PLAYBOOK_METHODS
])
