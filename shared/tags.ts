// Shared by the app and the server.
import type { TransactionSummary } from './transactions'

/** Where in a transaction a rule can look (ADR-006), with the names in the interface */
export const TAG_FIELDS = {
  counterparty: 'Counterparty',
  purpose: 'Purpose',
  // Which of them says more depends on the payment method.
  purpose_or_counterparty: 'Purpose or counterparty',
  counterparty_iban: 'IBAN',
} as const
export type TagField = keyof typeof TAG_FIELDS

export const MAX_TAG_NAME = 50
export const MAX_TAG_PATTERN = 200
export const MAX_TAG_RULES = 20

export interface TagRule {
  field: TagField
  pattern: string
  /** false: the field contains the pattern, ignoring case and spaces. true: regular expression. */
  isRegex: boolean
}

export interface TagInput {
  name: string
  /** #rrggbb */
  color: string
  /** A transaction gets the tag if at least one rule matches. */
  rules: TagRule[]
}

/** What is needed to display a tag */
export interface TagLabel {
  id: string
  name: string
  color: string
}

export interface Tag extends TagInput {
  id: string
  transactionCount: number
}

export interface TagOverview {
  /** In the order of the hierarchy, most important first */
  tags: Tag[]
  untaggedCount: number
}

export interface TagPreview {
  count: number
  /** The newest matches */
  transactions: (TransactionSummary & { counterpartyIban: string })[]
}
