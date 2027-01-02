import { defineHandler, getQuery } from 'nuxt/server'
import { requireAccount } from '../db/accounts'
import type { Tx } from '../db/rls'
import { parseFilter, type TransactionFilter } from '../transactions/list'
import { readJson } from './body'
import { useUserTx } from './db'
import { requireAccountId } from './params'

/**
 * Reads the filtered transactions of a bank account: ?month=...&tag=..., see parseFilter(). To
 * search, the same address is used with POST and { search: "..." }: what somebody searches for must
 * not be part of an address, because those end up in logs.
 */
export function defineFilterHandler<T>(read: (tx: Tx, accountId: string, filter: TransactionFilter) => Promise<T>) {
  return defineHandler(async (event) => {
    const accountId = requireAccountId(event)
    const body = event.req.method === 'POST' ? await readJson(event) as { search?: unknown } | undefined : undefined
    return useUserTx(event, async (tx) => {
      await requireAccount(tx, accountId)
      return read(tx, accountId, parseFilter(getQuery(event), body?.search))
    }, { readOnly: true })
  })
}
