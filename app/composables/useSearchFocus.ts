/** Asks the search field for the focus (Ctrl+K). Stays true until the field is there and has it. */
export const useSearchFocus = () => useState('search-focus', () => false)
