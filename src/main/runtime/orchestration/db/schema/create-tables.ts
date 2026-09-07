import type { OrchestrationDb } from '../orchestration-db'
import { createCoreTablesSql } from './create-core-tables-sql'
import { createGraphTablesSql } from './create-graph-tables-sql'
import { createPlaybookTablesSql } from './create-playbook-tables-sql'
import { createPlaybookV2TablesSql } from './create-playbook-v2-tables-sql'
import { createTeamTablesSql } from './create-team-tables-sql'

export function createTables(this: OrchestrationDb): void {
  this.db.exec(
    `${createCoreTablesSql()}\n${createGraphTablesSql()}\n${createPlaybookTablesSql()}\n${createPlaybookV2TablesSql()}\n${createTeamTablesSql()}`
  )
  this.createMailboxDeliveryIndexesIfPossible()
}

export type CreateTablesMethods = {
  createTables: typeof createTables
}

export function attachCreateTables(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    createTables
  })
}
