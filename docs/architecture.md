# Architecture Decision Records

Each ADR normally consists of six sections:
**Status**: Open, Decided
**Context**: Small description
**Considerations**: What has been considered
**Decisions & Reasons**:
| Decision | Reason |
| -------- | ------ |
**Consequences**: Possible Risks, Trade-Offs, etc.

If a decision changes, the ADR says so: The most recent decision is stated as above, with a change history as a seventh section. Each entry in the history consists of the old decision, its reason, and why it was changed.

## 1. Contents

| ADR | Summary |
| -------- | ------ |
| [ADR-000](#30-adr-000-base-architecture) | The basic technical decisions made, deciding which technologies are used. |
| [ADR-001](#31-adr-001-no-owned-identities) | The app does not store its own identities. |
| [ADR-002](#32-adr-002-multitenancy) | The app uses multitenancy and defines what exactly a tenant is. |
| [ADR-003](#33-adr-003-getting-data) | How transaction  data is fetched from where. |
| [ADR-004](#34-adr-004-storing-money-amounts) | How money amounts are imported and stored. |
| [ADR-005](#35-adr-005-used-packages) | Which npm-packages are used for extra functionality and why. |
| [ADR-006](#36-adr-006-tagging-transactions) | How transaction tags work. |
| [ADR-007](#37-adr-007-bond-james-bond-actually-its-about-graphs) | Major decisions on how the graphs look. |
| [ADR-008](#38-adr-008-search-and-filters) | How search queries and filters are handled. |

## 2. Requirements
The following lists the basis of decision making for all ADRs.

### 2.1 Security & Privacy
This app handles most sensitive data, which needs to be reflected by every decision. Zero-Trust principles are to be followed where possible. Any deviation from them must be reasoned in an ADR.

### 2.2 Open Source
The software shall be released publicly, if possible under the AGPLv3 license.

### 2.3 Ease-of-use
Both developing and deploying the app should be as easy as possible.

### 2.4 Correctness
At no point may the app display a wrong number to the user, as that could lead to devastating financial decisions.

### 2.5 Stability
The app should be able to withstand sudden shutdowns and function in a generally stable manner.

## 3. ADRs
The following lists the architectural decisions made before development.

### 3.0 ADR-000: Base Architecture
The app will be implemented in Nuxt v4, with a PostgreSQL Database, and use Drizzle as its ORM. PWA mode will be enabled for later phone capabilities.

pnpm config:
- Dependabot will take over dependency management. Only pinned dependencies are allowed
- pnpm's minimumReleaseAge is set to one day (1440 minutes)
- Only well-maintained packages are to be used
- Pre-install and Post-install scripts are blocked by default
- pnpm's no-downgrade trustPolicy is used

Deployment:
One Docker compose for each of production and development environments. The Deployment guide should read something like `cp .env.example .env && docker compose up -d` -> done (of course secure values need to be added in between).

Development:
These days my free time is much more valuable to me. So it's either Claude develops this app, or no one does. I don't know much Nuxt, just that its the best Monolith Framework out there, by virtue of a friend being part of its development team. I see myself as much of a project manager here, not a developer. Description and architecture therefore remain strictly in my hands; claude only reads from them.

As stand-in for whatever IDP is used in production, the dev environment ships its own Dex instance, with username `dev@badavis.local` and password `password`.

### 3.1 ADR-001: No owned Identities
**Status**: Decided

**Context**: As per [2.1](#21-security--privacy), a login functionality is needed for the app.

**Considerations**:
- The two main options are having the app own its identities together with password hashes in the database, or instead outsourcing authentication to an identity provider like Authentik or PocketID.
- When authenticating with an IDP, the session needs to be set in accordance with Zero Trust rules.

**Decisions & Reasons**: What has been decided and why
| Decision | Reason |
| -------- | ------ |
| Badavis will not have its own login capabilities. Instead, a generic OIDC endpoint will provide the necessary authentication. | No app-owned identity can replace modern Authentication flows and keep the same level of security. With identity providers as small as PocketID, virtually any homelab can employ one. |
| The app gets the `offline_access` permission from the IDP and uses that to refresh its token every five minutes. The exact behaviour depends on the IDP, but a session in no case lasts longer than 12 hours after deactivation. | Zero-Trust-Compliance [2.1](#21-security--privacy): a deactivated user loses access to the app almost immediately. |

**Consequences**:
- Authenticating with the app is considered safe.
- Trade-Off: Users' homelab could be too small for an identity provider, thereby forcing them to use another similar software.
- If the IDP is offline, badavis is unreachable.

### 3.2 ADR-002: Multitenancy
**Status**: Decided

**Context**: If multiple users are allowed on the app, each of them needs to get their own tenant in the app, preventing one from reading data of another. This multitenancy should best be enforced at database-level.

**Considerations**: 
- One Database per tenant: Complicated, expensive, but very safe
- Row-Level-Security: PostgreSQL-Lock in, not as complicated, "safe" trusts PostgreSQL
- Tags belong to the bank account
- Tags belong to the user

**Decisions & Reasons**:
| Decision | Reason |
| -------- | ------ |
| PostgreSQL's RLS will be used, in conjunction with Drizzle. | In families or single-person households, or even when sharing the app with a friend, rarely will the scenario occur, that one user seeing another's data is a deal-breaking problem. RLS gives database-level access control over rows with much less effort. |
| A "tenant" is the bank account; not the user. | The tenant being the bank account instead of the user enables shared accounts down the road. |
| Tags belong to the account rather than the user. | Pursuant to [2.4](#24-correctness), reading the same account as two different people should produce the same results. Thus, having the same metrics for all users of one account is valued higher than the customisation it lends. |
| An exception to RLS is applied in order to make logging in possible. The exception is kept as one small function. | Logging in requires a database lookup without the app's own user id, which with pure RLS would require an RLS rule allowing too much access. |
| Another exception is applied when creating a bank account, also a small function. | A new account is created with its first membership row in place. The same limitation applies. |
| FORCE RLS is turned off | FORCE RLS needs to be not used for the above reasons. The app never connects as database owner, so its impact would be minimal. |
| The Database owner is not a superuser | The database owner being a superuser is an unnecessary attack surface. |

**Consequences**:
- Clear communication of the limits of RLS is needed for end users; also, somewhat relatedly, who can still see the data (homelab admins).
- Users may not be able to set own tags on shared accounts.
- Exception functions to RLS must be handled with extra care.
- After first start, postgres and owner passwords can't be changed just by setting a different .env value.

### 3.3 ADR-003: Getting data
**Status**: Decided

**Context**: The app needs some way to get the newest data from the user's bank. Mismatches and missing transactions need to be accounted for where possible.

**Considerations**:
- Use the bank's API: FinTS implementation + internet access needed
- Use the bank's CSV export: no API key, but manual ingress. The app container needs no internet access. The CSV does not include transaction IDs
- Transaction checks: by date alone or by row value, or with cross-checks on balance amounts
- Data gaps: ignore, warn, reject

**Decisions & Reasons**:
| Decision | Reason |
| -------- | ------ |
| The MVP uses only CSV exports, FinTS is added to the roadmap. | FinTS adds some convenience, and a lot of paperwork as well as extra challenges such as storing the online-banking-key and complying to PSD2. It is therefore postponed. |
| The import is designed in a way such that FinTS is possible without breakage. | FinTS needs to be able to be added most easily later on, so it makes sense to plan for its implementation now. |
| Any other bank's csv export can be added with relative simplicity, by placing a new translator file in the correct folder and importing it in one more place. | Other users use different banks, which supply different-looking exports. If they were to adopt badavis, they should be able to implement their own transaction importer easily (see [2.3](#23-ease-of-use)). |
| Imported transactions are checked for uniqueness by their whole row value, as well as the balance before and after the transaction import. | This effort is easily justified through [2.4](#24-correctness). |
| Data gaps in imported data (such as days with no transactions) are handled based on duration: a gap of up to five days is ignored only if the balances on both sides match (assumed to be no transactions in that time); the user gets a note about any larger gap, but may still import. | On a less active bank account, a few days with no transaction is not unusual, but more than a week could mean the user has picked the wrong data, which they should be notified about. The app never rejects an import based on a data gap, as e.g. while backfilling old data, the bank might not supply all data, which should not hinder the user from using the app. |
| The user is warned about all data gaps with mismatching balances. | A data gap with balance mismatch is worth a warning to the user, as it makes it easy to seem like it conflicts with [2.4](#24-correctness). |

**Consequences**:
- Users have to manually import a fresh csv every month.
- Extra logic needs to be put in place for checking transactions on equality.
- This extra logic needs to sit separate from the csv translation workflow.
- The data explorer feature on the roadmap.

### 3.4 ADR-004: Storing money amounts
**Status**: Decided

**Context**: The app stores financial data, which pursuant to [2.4](#24-correctness) must not be incorrect. Rounding errors in floating point operations are well-known to impose problems on this. Checks for correctness help at every point possible.

**Considerations**:
- Store numbers as floats directly, accept minor mistakes
- Store numbers as BigInts

**Decisions & Reasons**:
| Decision | Reason |
| -------- | ------ |
| Numbers are checked against a strict pattern and cast into a bigint 100 times their value on ingress. | One extra check rejects malformed money amounts. |
| The balance before and after the transactions are used to check for correctness. Imports failing this check are rejected. | The extra computation is well worth the correctness and better calculations. |
| Transactions are checked in and of themselves: A transaction value that does not fit the exactly one of credit or debit of the same transaction is refused. | The transaction checks directly contribute to [2.4](#24-correctness). |

**Consequences**:
- The Frontend has to re-insert decimal points for displaying money amounts.

### 3.5 ADR-005: Used packages
**Status**: Decided

**Context**: Pursuant to ADR-000, major package installs need to be considered carefully.

**Considerations**:
- UI component Library: Quasar and Nuxt UI were considered.
- Charts Library: Vue-echarts and Nuxt Charts were considered.
- CSV parser: csv-parse, papaparse, self-write

**Decisions & Reasons**:
| Decision | Reason |
| -------- | ------ |
| UI Library: Nuxt UI | Nuxt UI is more actively maintained and can be made to look close to material design, even though it is not technically an implementation of MD. |
| Charts Library: Vue-Echarts | Vue-Echarts is maintained by a team rather than one person, as is the case for nuxt-charts. It is also more versatile and more natively supports our unusual charts. |
| CSV parser: Self-write for now | In the MVP period a self-write suffices. If other bank's csv exports get messier, papaparse can serve as a drop-in replacement. |

**Consequences**:
- ECharts needs a theme set up by hand to match Nuxt UI.
- Decision postponed: a separate csv parser package might be necessary down the line, triggering a history change in this ADR.

### 3.6 ADR-006: Tagging transactions
**Status**: Decided

**Context**: Transaction tags impact the main function of the app. Decisions made upon them have wide-ranging impacts on its usability. One consideration is how far tagging functionality is supposed to go in the MVP.

**Considerations**:
- Decide when to run the matching algorithm
- Transactions have exactly one tag vs have multiple tags
- Tags match one vs match multiple fields
- Decide upon concrete matching rules
- Tags that match a single transaction

**Decisions & Reasons**
| Decision | Reason |
| -------- | ------ |
| The matching algorithm is run on data import and on new tag creation, as well as when a tag changes. A preview of the newest 10 matched transactions is shown while the tag is being created. | Anytime the graphs are shown, all transactions need to have the correct tags. Pursuant to [2.3](#23-ease-of-use), the user should not have to run the matching algorithm manually. [2.3](#23-ease-of-use) also reasons the transactions preview. |
| Transactions can have multiple tags. | This functionality is needed later on, and not implementing it would introduce unnecessary choices to be made, like what to do if a transaction does match multiple tags. |
| Tags can match on multiple fields with an implicit OR logic. | The complexity added is acceptable when claude does it. |
| Matching is done in PostgreSQL, and through contains() by default. Regex is left as an option. Casing and spaces are ignored when matching with contains(); only casing is ignored for regex matching. | Most tags never need regexes, so [2.3](#23-ease-of-use) reasons for contains. The Postbank CSV including random blank characters means that blanks have to be ignored in order to make tagging easier. |
| There are no tags that match only a single transaction. | The purpose of tags is to group transactions in order to make the data more usable. Having tags that match a single transaction by id is an unnecessary feature by this metric. |

**Consequences**:
- A decision needs to be made regarding how transactions are counted. The hierarchy moves forward on the roadmap, and is now included in the MVP.
- The implicit OR logic will be amended by more logic gates after the MVP, triggering a history change on this ADR.

### 3.7 ADR-007: Bond, James Bond (actually, its about graphs)
**Status**: Decided

**Context**: As the centrepiece of the app, the waterfall graph and all other graphs need overarching rules as to how they display their data in a correct and consistent manner.

**Considerations**:
- How to display transactions matching multiple tags
- How to display transactions matching no tags at all
- How transactions are sorted into months and days
- How incomplete data is displayed
- How income and spending in one tag is handled (e.g. a refund)

**Decisions & Reasons**
| Decision | Reason |
| -------- | ------ |
| Transactions are displayed in graphs by one tag only. When matching multiple tags, the topmost tag in the tag hierarchy (ADR-006) is chosen. | Pursuant to [2.4](#24-correctness), transactions must not appear multiple times in the waterfall chart, as that would mean displaying incorrect money amounts. |
| Untagged transactions are displayed with a grey 'pseudo-tag' saying "Untagged". | This approach makes untagged transactions easy to find [2.3](#23-ease-of-use), while maintaining correctness of the displayed amounts [2.4](#24-correctness) |
| Transactions are bucketed by day of booking. | This follows the Postbank's CSV export. |
| Incomplete data, as in, a month that is missing more than a days' worth of transactions, is displayed in the graph, following the same rules as ADR-003. | Consistency within the app and [2.4](#24-correctness) reason for this. |
| If a tag holds both credit and debit transactions, they are added. A refund transaction therefore reduces spending on this tag. This does not apply to the "untagged" pseudo-tag. | This is a trade-off made to keep away from edge-cases and in favour of [2.3](#23-ease-of-use), while not impacting [2.4](#24-correctness). |

**Consequences**:
- Down the line, more options to bucket transactions into days and months could be added.
- In the MVP charts, a refund cannot be differentiated from spending, if the two match the same tag.
### 3.8 ADR-008: Search and Filters
**Status**: Decided

**Context**: Weighing [2.1](#21-security--privacy) against [2.3](#23-ease-of-use) is needed when filtering and searching for transactions, as the corresponding requests might give away sensitive data (search queries).

**Considerations**:
- What generally goes in the URL in the transaction explorer
- If filters and search queries should exist in the URL
- How requests can handle sensitive data
- Extra items to watch out for
- How search matches transactions

**Decisions & Reasons**
| Decision | Reason |
| -------- | ------ |
| The transaction explorer URL stores the year, month/all months, tag filters, and if the list or graph mode is selected. | Pursuant to [2.3](#23-ease-of-use), the URL should store as much as possible, as it makes sharing state with other users easier and state survives reloads. |
| Tag filters are stored in the URL by UUID/"untagged", but search queries aren't. | Tag ids don't give away any sensitive data and are therefore fine to store in the url. Search queries might do though, so the convenience of surviving reloads is compromised for privacy. |
| Search queries are handled via read-only POST requests instead of GET. | This allows the query to "hide" in the request body instead of being visible in the URL. |
| Spell check is turned off for the search bar. | Some browsers use external services for spell checking, which would expose the search query to the internet. |
| Search queries match transactions by both purpose and counterparty and ignore casing and spaces. | Matching both fields makes the search easier to use ([2.3](#23-ease-of-use)). Ignoring casing and spaces is chosen for consistency with [ADR-006](#36-adr-006-tagging-transactions). |

**Consequences**:
- Tag filters survive reloads, but search queries do not.
- Search queries never make it to browser history and most proxies won't log them.
