/**
 * The user can do something about this, so the message is shown to them. useUserTx() turns it into
 * a response with this status. All other errors become a "Server Error" without details.
 */
export class UserError extends Error {
  override name = 'UserError'

  constructor(message: string, readonly status = 422) {
    super(message)
  }
}
