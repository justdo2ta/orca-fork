import { ipcRenderer } from 'electron'
import type { ConversationApi } from '../../shared/conversation-types'

export function createConversationApi(): ConversationApi {
  return {
    capabilities: (target) => ipcRenderer.invoke('conversation:capabilities', target),
    projects: (query) => ipcRenderer.invoke('conversation:projects', { query }),
    list: () => ipcRenderer.invoke('conversation:list'),
    get: (id) => ipcRenderer.invoke('conversation:get', { id }),
    rename: (id, title) => ipcRenderer.invoke('conversation:rename', { id, title }),
    delete: (id) => ipcRenderer.invoke('conversation:delete', { id }),
    create: (args) => ipcRenderer.invoke('conversation:create', args),
    send: (args) => ipcRenderer.invoke('conversation:send', args),
    stop: (id, turnId) => ipcRenderer.invoke('conversation:stop', { id, turnId })
  }
}
