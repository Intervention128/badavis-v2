import type { Month } from '#shared/graphs'

/**
 * The selected month. It is part of the URL (?year=2026&month=03), so it survives a reload, can be
 * shared, and is the same in all views of a bank account.
 */
export function useSelectedMonth(months: () => Month[]) {
  const route = useRoute()
  /** Without a selection, the latest complete month: the current one would only show a part. */
  const defaultMonth = computed(() => (months().findLast(m => m.isComplete) ?? months().at(-1))?.month ?? '')
  return computed({
    get: () => {
      const wanted = `${route.query.year}-${String(route.query.month).padStart(2, '0')}`
      return months().some(m => m.month === wanted) ? wanted : defaultMonth.value
    },
    set: (value) => {
      const [year, month] = value.split('-')
      // Replaces the current entry, so that "back" leaves the page instead of going through all months.
      navigateTo({ query: { ...route.query, year, month } }, { replace: true })
    },
  })
}
