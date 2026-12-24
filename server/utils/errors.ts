import { createError } from 'nuxt/server'
import { UserError } from '../errors'

/** Passes the message of a UserError on to the user. */
export async function withUserErrors<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn()
  }
  catch (error) {
    if (error instanceof UserError) throw createError({ status: error.status, message: error.message })
    throw error
  }
}
