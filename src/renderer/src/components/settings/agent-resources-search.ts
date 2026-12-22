import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from './search/settings-search-keywords'

export const getAgentResourcesPaneSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('auto.components.settings.agentResources.search.title', 'Agent Resources'),
    description: translate(
      'auto.components.settings.agentResources.search.description',
      'Inspect and edit project instructions, skills, MCP configs, prompts, and agent files.'
    ),
    keywords: [
      ...translateSearchKeyword('auto.components.settings.agentResources.search.skills', 'skills'),
      ...translateSearchKeyword(
        'auto.components.settings.agentResources.search.instructions',
        'AGENTS.md'
      ),
      ...translateSearchKeyword(
        'auto.components.settings.agentResources.search.claude',
        'CLAUDE.md'
      ),
      ...translateSearchKeyword('auto.components.settings.agentResources.search.mcp', 'MCP'),
      ...translateSearchKeyword(
        'auto.components.settings.agentResources.search.prompts',
        'prompts'
      ),
      ...translateSearchKeyword(
        'auto.components.settings.agentResources.search.config',
        'agent config'
      )
    ]
  }
])
