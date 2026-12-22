import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { test } from './desktop/electron-fixtures/orca-app'

test.use({ orcaAppExtraArgs: ['--remote-debugging-port=0'] })

test('creates a persona team and reopens its saved configuration through Electron CDP', async ({
  electronApp,
  orcaPage
}, testInfo) => {
  const userData = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const port = readFileSync(join(userData, 'DevToolsActivePort'), 'utf8').split('\n')[0]
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  const page = browser
    .contexts()[0]
    .pages()
    .find((candidate) => candidate.url() === orcaPage.url())!
  page.setDefaultTimeout(15_000)
  await page.evaluate(async () => {
    const state = window.__store!.getState()
    await state.updateSettings({ uiLanguage: 'en' })
    state.openSettingsPage()
  })
  await page.getByRole('button', { name: 'Orchestration', exact: true }).click()
  await page.getByRole('button', { name: 'Create a team', exact: true }).click()
  await page.getByLabel('Team name', { exact: true }).fill('백엔드 QA팀 CDP')
  await page
    .getByLabel('What should this team do?', { exact: true })
    .fill('API와 DB, 예외 처리를 검수하고 근거를 보고합니다.')
  await page.getByRole('button', { name: 'Start with an example', exact: true }).click()
  await expect(page.getByRole('heading', { name: '서지윤 · 팀장', exact: true })).toBeVisible()
  const mainCard = page
    .locator('article')
    .filter({ has: page.getByText(/^(codex|claude|grok) · Team lead$/) })
  await mainCard.getByRole('button', { name: 'Edit', exact: true }).click()
  await mainCard.getByLabel('Virtual name', { exact: true }).fill('박민지')
  await mainCard.getByLabel('Job title', { exact: true }).fill('QA 팀장')
  await mainCard.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('combobox', { name: 'Where can you call this team?', exact: true }).click()
  await page.getByRole('option', { name: 'All projects on this host', exact: true }).click()
  await page.getByRole('button', { name: 'Save team', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Start with this team', exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('백엔드 QA팀 CDP: please carry out the team’s task.', { exact: true })
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('agent-team-personas.png'), fullPage: true })
  await page.getByRole('button', { name: 'Start with this team', exact: true }).click()
  await expect(page.getByLabel('What should the team work on?', { exact: true })).toHaveValue(
    'API와 DB, 예외 처리를 검수하고 근거를 보고합니다.'
  )
  await expect(page.getByRole('combobox', { name: 'Select team', exact: true })).toContainText(
    '백엔드 QA팀 CDP'
  )
  await page.getByRole('button', { name: 'Back to teams', exact: true }).click()
  const saved = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: '백엔드 QA팀 CDP', exact: true }) })
  await saved.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByRole('heading', { name: '박민지 · QA 팀장', exact: true })).toBeVisible()
  await expect(page.getByLabel('Team name', { exact: true })).toHaveValue('백엔드 QA팀 CDP')
  await page.getByRole('button', { name: 'Back to app', exact: true }).click()
  await page.getByRole('button', { name: 'Select team', exact: true }).first().click()
  const teamPanel = page.getByRole('dialog', { name: 'Agent teams', exact: true })
  await expect(teamPanel.getByLabel('What should the team work on?', { exact: true })).toBeVisible()
  await teamPanel.getByRole('combobox', { name: 'Select team', exact: true }).click()
  await expect(page.getByRole('option', { name: '백엔드 QA팀 CDP', exact: true })).toBeVisible()
  await browser.close()
})
