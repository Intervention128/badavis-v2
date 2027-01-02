import { listTransactions } from '../../../transactions/list'
import { defineFilterHandler } from '../../../utils/filter'

// Transactions, newest first, 50 at a time.
export default defineFilterHandler(listTransactions)
