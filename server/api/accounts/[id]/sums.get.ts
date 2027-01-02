import { sumTransactions } from '../../../transactions/list'
import { defineFilterHandler } from '../../../utils/filter'

// The transactions that transactions.get.ts lists for the same filter, added up for a graph.
export default defineFilterHandler(sumTransactions)
