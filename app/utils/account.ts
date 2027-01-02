import type { AccountDetails } from '#shared/account'
import type { GraphData } from '#shared/graphs'

/** What pages/accounts/[id].vue loads and passes on to each of its views */
export interface AccountView {
  data: AccountDetails
  /** Missing if the graphs could not be calculated */
  graphs?: GraphData
  /** Loads both again, after a change of tags */
  refresh: () => Promise<void>
}
