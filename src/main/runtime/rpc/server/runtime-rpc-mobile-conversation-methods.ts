/** 대화 기록은 실행 호스트가 소유하므로 execution-host 경로로 보낸다. */
export const MOBILE_CONVERSATION_RPC_METHODS = [
  'conversation.capabilities',
  'conversation.projects',
  'conversation.list',
  'conversation.get',
  'conversation.create',
  'conversation.send',
  'conversation.stop'
] as const
