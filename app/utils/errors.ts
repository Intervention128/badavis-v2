/** The message the server sent with an error, if there is one. */
export function serverMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return (error as { data?: { message?: string } } | undefined)?.data?.message ?? fallback
}
