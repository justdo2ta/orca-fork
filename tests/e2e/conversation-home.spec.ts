import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { test } from './desktop/electron-fixtures/orca-app'
import { ALL_TUI_AGENTS } from '../../src/shared/agent-launch/catalog/tui-agent-display-names'

test.use({ seedTestRepo: false, orcaAppExtraEnv: { ELECTRON_RENDERER_URL: '' } })

test('home conversations run without a project and can search registered folders', async ({
  orcaPage,
  registerPostElectronShutdownCleanup
}, testInfo) => {
  const directory = await mkdtemp(join(tmpdir(), 'orca-conversation-e2e-'))
  registerPostElectronShutdownCleanup(() => rm(directory, { recursive: true, force: true }))
  const script = join(directory, 'conversation-agent.cjs')
  await copyFile(join(process.cwd(), 'tests', 'e2e', 'fixtures', 'conversation-agent.cjs'), script)
  await chmod(script, 0o700)
  let executable = script
  if (process.platform === 'win32') {
    executable = join(directory, 'codex.cmd')
    await writeFile(executable, `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`)
  }
  await orcaPage.evaluate(
    async ({ executable, disabledAgents }) => {
      await window.api.settings.set({
        uiLanguage: 'en',
        theme: 'light',
        defaultTuiAgent: 'codex',
        agentCmdOverrides: { codex: `"${executable}"` },
        disabledTuiAgents: disabledAgents,
        agentDefaultArgs: { codex: '' }
      })
    },
    { executable, disabledAgents: ALL_TUI_AGENTS.filter((agent) => agent !== 'codex') }
  )
  await orcaPage.reload()
  await orcaPage.waitForFunction(() => window.__store?.getState().workspaceSessionReady)

  const home = orcaPage.getByRole('region', { name: 'Home conversations' })
  await expect(home.getByRole('heading', { name: 'What would you like to ask?' })).toBeVisible()
  const chatNavigation = orcaPage.getByRole('button', { name: 'AI Chat', exact: true })
  await expect(chatNavigation).toBeVisible()
  const mobilePosition = await orcaPage.getByRole('button', { name: /Orca Mobile/ }).boundingBox()
  const chatPosition = await chatNavigation.boundingBox()
  expect(chatPosition!.y).toBeGreaterThan(mobilePosition!.y)
  const cdp = await orcaPage.context().newCDPSession(orcaPage)
  await cdp.send('Page.enable')
  await cdp.detach()
  await home.getByRole('button', { name: 'General', exact: true }).click()
  await expect(
    orcaPage.getByText('No matching projects. You can ask a general question.').first()
  ).toBeVisible()
  await orcaPage.keyboard.press('Escape')
  await expect(home.getByRole('combobox', { name: 'Agent', exact: true })).toBeEnabled()
  await home.getByRole('combobox', { name: 'Agent', exact: true }).click()
  await orcaPage.getByRole('option', { name: 'Codex', exact: true }).click()
  await home.getByRole('combobox', { name: 'Model', exact: true }).click()
  await orcaPage.getByRole('option', { name: 'Conversation Fixture', exact: true }).click()
  await home.getByRole('combobox', { name: 'Effort', exact: true }).click()
  await orcaPage.getByRole('option', { name: 'High', exact: true }).click()
  await expect(orcaPage.getByRole('option', { name: 'High', exact: true })).toBeHidden()
  await orcaPage.screenshot({ path: testInfo.outputPath('home-zero-projects.png'), fullPage: true })

  const history = orcaPage.getByRole('region', { name: 'Recent conversations' })
  const newChat = history.getByRole('button', { name: 'New chat', exact: true })
  const historySearch = history.getByRole('searchbox')
  const helloSession = history.getByRole('button', { name: /^Say hello/ })
  const question = home.getByRole('textbox', { name: 'Question', exact: true })
  await question.fill('Say hello')
  await home.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(home.getByText('Fixture answer 1: Say hello.', { exact: false })).toBeVisible()
  await expect(
    home.getByText('Model conversation-fixture; model_reasoning_effort="high".', { exact: false })
  ).toBeVisible()
  const userMessage = home.locator('article[data-message-role="user"] > div').first()
  const agentMessage = home.locator('article[data-message-role="assistant"] > div').first()
  const userPosition = await userMessage.boundingBox()
  const agentPosition = await agentMessage.boundingBox()
  expect(userPosition!.x).toBeGreaterThan(agentPosition!.x)
  expect(userPosition!.x + userPosition!.width).toBeGreaterThan(
    agentPosition!.x + agentPosition!.width
  )
  const userSurface = await userMessage
    .locator(':scope > div')
    .evaluate((element) => getComputedStyle(element).backgroundColor)
  const agentSurface = await agentMessage
    .locator(':scope > div')
    .evaluate((element) => getComputedStyle(element).backgroundColor)
  expect(userSurface).not.toEqual(agentSurface)
  await orcaPage.screenshot({
    path: testInfo.outputPath('conversation-bubbles-light.png'),
    fullPage: true
  })
  await orcaPage.evaluate(() => window.__store!.getState().updateSettings({ theme: 'dark' }))
  await expect(orcaPage.locator('html')).toHaveClass(/dark/)
  await orcaPage.screenshot({
    path: testInfo.outputPath('conversation-bubbles-dark.png'),
    fullPage: true
  })
  await orcaPage.evaluate(() => window.__store!.getState().updateSettings({ theme: 'light' }))
  await question.fill('Continue the greeting')
  await expect(home.getByRole('button', { name: 'Send', exact: true })).toBeEnabled()
  await question.press('Enter')
  await expect(
    home.getByText('Fixture answer 2: Continue the greeting.', { exact: false })
  ).toBeVisible()
  await expect(helloSession).toHaveAttribute('aria-current', 'page')
  await expect(home.getByRole('heading', { name: 'Say hello', exact: true })).toBeVisible()
  await expect(home.getByRole('combobox', { name: 'Recent conversations' })).toHaveCount(0)
  await question.fill('Draft for hello')
  await newChat.click()
  await expect(home.getByRole('heading', { name: 'What would you like to ask?' })).toBeVisible()
  await question.fill('Unsent new question')
  await home.getByRole('combobox', { name: 'Model', exact: true }).click()
  await orcaPage.getByRole('option', { name: 'Conversation Fixture', exact: true }).click()
  await helloSession.click()
  await expect(question).toHaveValue('Draft for hello')
  await expect(
    home.getByText('Fixture answer 2: Continue the greeting.', { exact: false })
  ).toBeVisible()
  await newChat.click()
  await expect(question).toHaveValue('Unsent new question')
  await expect(home.getByRole('combobox', { name: 'Model', exact: true })).toContainText(
    'Conversation Fixture'
  )
  await question.fill('Second conversation')
  await question.press('Enter')
  await expect(
    home.getByText('Fixture answer 1: Second conversation.', { exact: false })
  ).toBeVisible()
  const secondSession = history.getByRole('button', { name: /^Second conversation/ })
  await expect(secondSession).toHaveAttribute('aria-current', 'page')
  await historySearch.fill('hello')
  await expect(helloSession).toBeVisible()
  await expect(secondSession).toBeHidden()
  await orcaPage.getByRole('tab', { name: 'Projects', exact: true }).click()
  await expect(history).toBeHidden()
  await orcaPage.getByRole('tab', { name: 'Chats', exact: true }).click()
  await expect(historySearch).toHaveValue('hello')
  await historySearch.fill('no matching session')
  await expect(history.getByText('No matching conversations.', { exact: true })).toBeVisible()
  await history.getByRole('button', { name: 'Clear search', exact: true }).click()
  await expect(secondSession).toBeVisible()
  await helloSession.click()
  await expect(question).toHaveValue('Draft for hello')
  await question.fill('Slow response')
  await question.press('Enter')
  await expect(helloSession).toContainText('Responding')
  await helloSession.click({ button: 'right' })
  await expect(orcaPage.getByRole('menuitem', { name: 'Delete', exact: true })).toBeDisabled()
  await orcaPage.keyboard.press('Escape')
  await secondSession.click()
  await expect(
    home.getByRole('heading', { name: 'Second conversation', exact: true })
  ).toBeVisible()
  await expect(helloSession).not.toContainText('Responding')
  await helloSession.click()
  await expect(home.getByText('Fixture answer 3: Slow response.', { exact: false })).toBeVisible()
  await orcaPage.reload()
  await expect(home.getByRole('heading', { name: 'Say hello', exact: true })).toBeVisible()
  await expect(helloSession).toHaveAttribute('aria-current', 'page')
  await expect(home.getByText('Fixture answer 3: Slow response.', { exact: false })).toBeVisible()
  await orcaPage.screenshot({
    path: testInfo.outputPath('conversation-history-light.png'),
    fullPage: true
  })
  await orcaPage.evaluate(() => window.__store!.getState().updateSettings({ theme: 'dark' }))
  await expect(orcaPage.locator('html')).toHaveClass(/dark/)
  await orcaPage.screenshot({
    path: testInfo.outputPath('conversation-history-dark.png'),
    fullPage: true
  })
  await orcaPage.evaluate(() => window.__store!.getState().updateSettings({ theme: 'light' }))

  const project = join(directory, 'Conversation Project')
  await mkdir(project)
  await writeFile(
    join(project, 'README.md'),
    '# Conversation project\nCONVERSATION_PROJECT_MARKER\n'
  )
  await orcaPage.evaluate(async (path) => {
    const added = await window.api.repos.add({ path, kind: 'folder' })
    if ('error' in added) {
      throw new Error(added.error)
    }
  }, project)
  await chatNavigation.click()
  await newChat.click()
  await home.getByRole('button', { name: 'General', exact: true }).click()
  await orcaPage.getByPlaceholder('Search projects, paths or hosts…').fill('Conversation Project')
  await orcaPage.getByRole('option', { name: /Conversation Project.*Local/ }).click()
  await question.fill('What does README say?')
  await expect(home.getByRole('button', { name: 'Send', exact: true })).toBeEnabled()
  await home.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(home.getByText('Project marker read.', { exact: false })).toBeVisible()
  await expect(home.getByText('Project sources', { exact: true })).toBeVisible()
  await expect(home.getByText(/^README\.md:1/)).toBeVisible()
  await question.fill('Project follow-up draft')
  await historySearch.fill('Conversation Project')
  await expect(history.getByRole('button', { name: /^What does README say/ })).toBeVisible()
  await orcaPage.getByRole('tab', { name: 'Projects', exact: true }).click()
  const folderWorkspace = orcaPage.locator('[role="option"][data-worktree-id]').first()
  await expect(folderWorkspace).toBeVisible()
  await folderWorkspace.click()
  await expect(home).toBeHidden()
  await chatNavigation.click()
  await expect(orcaPage.getByRole('tab', { name: 'Chats', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  await expect(
    home.getByRole('heading', { name: 'What does README say?', exact: true })
  ).toBeVisible()
  await expect(question).toHaveValue('Project follow-up draft')
  await expect(historySearch).toHaveValue('Conversation Project')
  await historySearch.fill('')
  await orcaPage.screenshot({
    path: testInfo.outputPath('home-project-answer.png'),
    animations: 'disabled',
    fullPage: true
  })

  await secondSession.click({ button: 'right' })
  await expect(
    home.getByRole('heading', { name: 'What does README say?', exact: true })
  ).toBeVisible()
  await orcaPage.screenshot({
    path: testInfo.outputPath('session-context-menu.png'),
    animations: 'disabled'
  })
  await orcaPage.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  const renameDialog = orcaPage.getByRole('dialog', { name: 'Rename conversation', exact: true })
  const titleInput = renameDialog.getByRole('textbox', { name: 'Title', exact: true })
  await expect(titleInput).toHaveValue('Second conversation')
  await titleInput.fill('   ')
  await expect(renameDialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await titleInput.fill('Renamed second conversation')
  await titleInput.press('Enter')
  await expect(renameDialog).toBeHidden()
  const renamedSecond = history.getByRole('button', { name: /^Renamed second conversation/ })
  await expect(renamedSecond).toBeVisible()
  await expect(question).toHaveValue('Project follow-up draft')
  await renamedSecond.click({ button: 'right' })
  await orcaPage.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  const deleteDialog = orcaPage.getByRole('dialog', { name: 'Delete conversation?', exact: true })
  await expect(deleteDialog).toContainText('Renamed second conversation')
  await deleteDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(renamedSecond).toBeVisible()
  await renamedSecond.click({ button: 'right' })
  await orcaPage.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(renamedSecond).toBeHidden()
  await expect(question).toHaveValue('Project follow-up draft')

  const projectSession = history.getByRole('button', { name: /^What does README say/ })
  await projectSession.focus()
  await projectSession.press('Shift+F10')
  await orcaPage.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  await titleInput.fill('Project review')
  await renameDialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(home.getByRole('heading', { name: 'Project review', exact: true })).toBeVisible()
  await orcaPage.reload()
  await chatNavigation.click()
  await expect(home.getByRole('heading', { name: 'Project review', exact: true })).toBeVisible()
  await expect(renamedSecond).toBeHidden()
  await history.getByRole('button', { name: /^Project review/ }).click({ button: 'right' })
  await orcaPage.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  await orcaPage.screenshot({
    path: testInfo.outputPath('session-delete-dialog.png'),
    animations: 'disabled'
  })
  await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(home.getByRole('heading', { name: 'What would you like to ask?' })).toBeVisible()
  await expect(helloSession).toBeVisible()
  await orcaPage.reload()
  await chatNavigation.click()
  await expect(home.getByRole('heading', { name: 'What would you like to ask?' })).toBeVisible()
  await expect(history.getByRole('button', { name: /^Project review/ })).toBeHidden()
})

test.describe('fresh profile conversations', () => {
  test.use({ dismissOnboarding: false })

  test('onboarding can open conversations before choosing any project', async ({
    orcaPage
  }, testInfo) => {
    await orcaPage.evaluate(() => window.__store!.getState().updateSettings({ uiLanguage: 'en' }))
    await orcaPage.getByRole('button', { name: /^Continue/ }).click()
    await expect(orcaPage.getByRole('heading', { name: /Pick your default agent/i })).toBeVisible()
    await orcaPage.getByRole('button', { name: 'Codex', exact: true }).click()
    await orcaPage
      .getByRole('button', { name: 'Start chatting without a project', exact: true })
      .click()
    await expect(orcaPage.getByRole('heading', { name: /Pick your default agent/i })).toBeHidden()
    const home = orcaPage.getByRole('region', { name: 'Home conversations' })
    await expect(home.getByRole('heading', { name: 'What would you like to ask?' })).toBeVisible()
    await expect(home.getByRole('combobox', { name: 'Agent', exact: true })).toContainText('Codex')
    await expect(home.getByRole('textbox', { name: 'Question', exact: true })).toBeVisible()
    await home.getByRole('button', { name: 'General', exact: true }).click()
    // 새 프로필에는 기본 Home 프로젝트만 있고, 선택하지 않아도 질문할 수 있다.
    await expect(orcaPage.getByText('No project required')).toBeVisible()
    await orcaPage.keyboard.press('Escape')
    await orcaPage.screenshot({
      path: testInfo.outputPath('fresh-profile-conversation-home.png'),
      fullPage: true
    })
  })
})
