# Agent feature: requirement analysis and implementation guideline

Status: **phases 1 to 6 are built.** The recommended option was taken for every decision in section 3. Sections 1 to 12 are the original proposal; where the build differs, section 13 is correct.

## 1. The requirement

| # | Requirement | Meaning in the product |
|---|---|---|
| R1 | Agents apply through the website | A public "Become an agent" page and an application form |
| R2 | Admin approves | An admin queue with approve and reject, with reasons |
| R3 | Approved agents get an agent dashboard | A separate agent account, like the tenant and owner accounts |
| R4 | Agents list properties only in the areas they applied for | The server refuses a listing outside the agent's approved areas |
| R5 | Agents set a charge per settlement, fixed or percentage | A fee shown before contact, locked per deal, recorded when the deal closes |
| R6 | Agents communicate with clients | Chat, enquiries and viewings go to the agent |
| R7 | Clients communicate only through the agent about a property | For an agent-managed property the tenant never gets a direct route to the property owner |

**Terms used below**
- **Client / tenant:** the person looking for a home.
- **Property owner:** the person who has the right to let the home.
- **Agent:** an approved person or agency who manages the listing for the owner.
- **Manager:** whoever handles a listing day to day: the agent if there is one, otherwise the owner.
- **Settlement:** a completed deal. In this guideline, the moment both sides have signed the rental agreement.

## 2. What exists today

| Area | Current state | Effect on this feature |
|---|---|---|
| Agent flag | `User.isAgent` and `agencyName` exist, but only the seed sets them. No sign-up or approval | Replace with a real agent profile |
| Listing limit | Users with `isAgent` skip the free limit of 3 active listings | Must become a rule tied to approval |
| Accounts | `tenant`, `landlord`, `admin` (`lib/account-mode.ts`) | Add `agent` |
| Ownership | `Listing.owner`, and `landlord` on `Conversation`, `Viewing`, `Agreement`, `Tenancy`, `RentPayment` | One field means both "legal owner" and "person handling it". These must be separated. This is the largest part of the work |
| Areas | 33 fixed areas in `lib/areas.ts` | Reuse for agent coverage |
| Contact | Chat, plus a phone reveal that returns the listing contact | Route to the manager |
| Agreements | Owner and tenant sign with an SMS code; text is sealed | Keep. The owner remains the legal party |
| Admin | Queues, moderation, suspension, append-only audit log | Extend |
| Payments | Demo only; no gateway | Agent fees are recorded, not collected online, at first |

## 3. Decisions needed before building

| # | Question | Options | Recommended |
|---|---|---|---|
| D1 | Can owners still list directly, without an agent? | (a) Yes, agents are an extra choice (b) All listings must go through an agent | **(a)** Keeps the current product working |
| D2 | Who pays the agent's charge? | Tenant, owner, or the agent chooses per listing | **Agent chooses per listing: tenant, owner or split.** Always shown to the tenant |
| D3 | What is the percentage a percentage of? | One month's rent, or rent plus service charge | **One month's rent** |
| D4 | Should the platform limit charges? | No limit, or a maximum | **A configurable maximum**, e.g. 100% of one month's rent |
| D5 | Does ToLet Dhaka take a share? | None, a share of each settlement, or an agent subscription | **None at first**; store a `platformShare` field set to 0 |
| D6 | Must the property owner confirm the agent may list the home? | Yes (SMS code), or trust the agent | **Yes.** Without it anyone approved could list homes they have no right to |
| D7 | Is an area exclusive to one agent? | Exclusive, or several agents per area | **Several** |
| D8 | What must an applicant provide? | National ID only, or also a trade licence | **Verified National ID required; trade licence required for agencies, optional for individuals** |
| D9 | How many areas per agent? | Any number, or a cap | **Up to 5**, more on request |
| D10 | Does the property owner see the tenant chat? | No access, or read-only | **No chat access.** The owner sees a progress summary and signs agreements |

Also confirm with a lawyer whether brokerage in Bangladesh needs a licence or limits what may be charged, and update the terms and privacy pages for agents.

## 4. Roles and accounts

- Add `agent` to `roles` and to `activeRole`, and to `AccountMode` / `MemberMode`.
- Only an **approved** agent can switch to the agent account. One person can keep tenant and owner accounts too; each account shows only its own features. Admin accounts stay admin-only.
- Home page of the mode: `/agent`.
- Notifications get a new `agent` audience.
- A person cannot enquire on, review or earn a fee from a listing they own or manage.

| Capability | Tenant | Direct owner | Owner with an agent | Agent | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Create and edit a listing | | ✓ | | ✓ (own areas) | |
| Answer enquiries, run viewings | | ✓ | | ✓ | |
| Prepare an agreement | | ✓ | | ✓ | |
| Sign an agreement | ✓ | ✓ | ✓ | | |
| Set the agent charge | | | | ✓ | caps only |
| Withdraw the agent's mandate | | | ✓ | | ✓ |
| Approve agents, resolve disputes | | | | | ✓ |

## 5. Data model

### New collections

**`AgentApplication`**: `user`, `type` (individual | agency), `agencyName`, `tradeLicenceNo`, `documents[]` (private media), `officeAddress`, `areas[]`, `experienceYears`, `about`, `proposedFee`, `acceptedCodeAt`, `status` (pending | approved | rejected | withdrawn), `reviewedBy`, `reviewedAt`, `note`. One pending application per user.

**`AgentProfile`** (created on approval): `user` (unique), `status` (active | suspended | revoked), `displayName`, `photo`, `areas[]` (approved only), `defaultFee`, `officeAddress`, `workingHours`, `stats` (listings, settlements, response time), `approvedAt`.

**`Mandate`** (the owner's permission): `listing`, `agent`, `owner`, `status` (pending | active | declined | ended), `confirmedAt` with phone, IP and device, `endedBy`, `endReason`. At most one active mandate per listing.

**`Settlement`**: `number` (from `Counter`), `agreement` (unique), `listing`, `agent`, `owner`, `tenant`, `fee` (snapshot), `rentBasis`, `amount`, `shares` {tenant, owner}, `platformShare`, `status` (due | part_paid | paid | disputed | waived | void), `payments[]` (payer, method, reference, date, confirmedAt).

### The fee shape (used in profile, listing and snapshots)

```ts
{ type: "fixed" | "percent", value: number, payer: "tenant" | "owner" | "split", tenantPortion?: number /* % when split */ }
```

Money is whole taka. Percentage amounts are rounded to the nearest taka, in one function in `lib/fees.ts` that every screen and the server use.

### Changes to existing collections

| Model | Add | Meaning |
|---|---|---|
| `Listing` | `agent` (nullable), `manager` (required), `agentFee` | `owner` stays the property owner; `manager` = `agent ?? owner` |
| `Conversation` | `manager`, `agent`, `feeQuote` | The fee the tenant was shown when they first enquired |
| `Viewing` | `manager`, `agent` | Who confirms and attends |
| `Agreement` | `agent`, `agentTerms` | Agent name and fee become part of the sealed text |
| `Tenancy` | `agent` | Keeps the history |
| `User` | `agent` role; remove `isAgent` after migration | |
| `Notification` | audience `agent` | |
| `AdminAction` | new action keys and target types | |

**The key rule:** every check that asks "may this person handle this enquiry, listing or viewing?" uses `manager`. Every check that asks "who is the legal landlord?" uses `owner` / `landlord`. Put both in one module (`lib/roles-on-record.ts`) and do not compare ids inline. About 120 lines in the code mention these fields today and each needs to be classified as one or the other.

**Migration:** set `manager = owner` on all existing listings, conversations and viewings (add to `lib/migrations.ts`). Give seeded agents (`isAgent: true`) an approved `AgentProfile` with their listings' areas.

## 6. Workflows

### 6.1 Application and approval (R1, R2)

1. `/become-agent` explains the programme and the code of conduct.
2. The applicant must be signed in, phone-verified and have a **verified National ID** (existing flow).
3. Form: type, agency name, licence, documents, office address, areas, experience, proposed charge, acceptance of the rules.
4. Admin queue **Agent applications**, oldest first, with a response target (suggest 72 hours). The admin sees ID status, documents, history, reports against the person.
5. Decisions: **approve** (may tick a subset of the requested areas), **ask for more information**, **reject** with a reason. All are audited and notified.
6. Rejected applicants may reapply after 30 days.

Later changes: adding an area is a new request to admin. Removing an area (by agent or admin) pauses that area's listings with a hold.

### 6.2 Agent listing and owner consent (R4, D6)

1. In the wizard the area list shows only approved areas.
2. The server checks `listing.area ∈ profile.areas` on **create, edit, resume, renew**, not only in the interface.
3. If the map pin is far from the chosen area's centre (suggest over 3 km), add a moderation flag.
4. The agent enters the owner's name and mobile. An account is found or created for that number, as agreements already do for tenants.
5. The owner gets an SMS link, signs in with a code and sees the listing and the charge, then confirms or declines.
6. The listing goes live only after **confirmation and** the normal automatic checks.
7. Warn about duplicates: same owner or photos or address already listed.
8. The owner can end the mandate at any time. The listing is paused; deals already quoted keep their terms (see 6.5).

### 6.3 Communication only through the agent (R6, R7)

For a listing with an agent:

| Channel | Behaviour |
|---|---|
| Enquiry and chat | Between tenant and agent |
| Phone reveal | Returns the agent's number only |
| Viewings | Agent's viewing hours; agent confirms; optional notice to the owner |
| Listing page | "Managed by *Agent*", their verification, areas and charge. No owner name or number |
| Exact address | Shared by the agent in chat, as today |
| Agreement | Owner's name appears (they are the legal party). The tenant sees the agent as the contact; the owner's phone is not displayed |
| My home | Contact is the agent while the mandate is active |
| API responses | Never include the owner's id, name or phone to the tenant before an agreement is sent |

An app cannot stop people who meet at a visit from swapping numbers. What it can do: hide owner details everywhere, show the charge and rules to both sides, flag numbers typed in chat for review, and record every viewing so a bypassed fee can be raised as a dispute.

### 6.4 Charges (R5)

- The agent sets a default charge and may override it per listing, within the platform maximum.
- The listing page and enquiry form show the charge in taka before the first message, and add it to the move-in cost.
- On the first enquiry the charge is copied to the conversation. Later changes affect new enquiries only.
- If rent is renegotiated, a percentage charge is recalculated on the **agreed** rent; the percentage itself does not change.
- A changed rate for an existing enquiry needs the paying side's explicit acceptance.

### 6.5 Settlement

1. The agent prepares the agreement; it names the owner, the tenant, the agent and the charge.
2. Tenant and owner each sign with their SMS code (existing flow).
3. When the second signature lands, `startTenancy` also creates one `Settlement` and issues its number.
4. Each payer records payment (cash, bKash, bank and so on); the agent confirms it and a receipt is issued. This mirrors rent payments.
5. Either side can open a **dispute**; admin decides (uphold, waive, adjust) with a reason.
6. A cancelled agreement creates no settlement. Settlements are never deleted, only voided.

After move-in, decide per mandate whether the agent keeps managing the tenancy. Rent receipts remain the owner's, with the agent allowed to issue them on the owner's behalf if the owner permits.

### 6.6 Suspension and revocation

Suspending or revoking an agent: signs them out of agent features, pauses their managed listings with a hold, cancels upcoming viewings and warns tenants not to pay, notifies owners (who may relist directly), keeps settlements and disputes open for admin. Extend `suspendUser` in `lib/admin.ts` to cover managed listings.

## 7. Screens

| Path | Who | Content |
|---|---|---|
| `/become-agent`, `/become-agent/apply`, `/become-agent/status` | Public / applicant | Programme, form, progress |
| `/agent` | Agent | To-do list (replies, viewings, owner confirmations, payments), key numbers |
| `/agent/listings` (+ new, edit) | Agent | Managed listings, mandate status, area filter |
| `/agent/enquiries` | Agent | Lead pipeline with the existing lead statuses, private notes |
| `/agent/viewings` | Agent | Calendar and viewing hours |
| `/agent/clients` | Agent | Tenants and owners they work with |
| `/agent/agreements` | Agent | Drafts and signed agreements |
| `/agent/earnings` | Agent | Settlements: due, paid, disputed; receipts; export |
| `/agent/profile` | Agent | Public profile, areas, default charge |
| `/agents`, `/agents/[id]` | Public | Directory by area and public profile |
| `/dashboard` additions | Owner | Mandate requests, homes managed by an agent, end mandate |
| `/admin/agent-applications`, `/admin/agents`, `/admin/settlements` | Admin | Review, manage areas, caps, disputes |

Reuse the existing chat, viewing, agreement and listing-wizard components rather than copying them.

## 8. API

| Endpoint | Purpose |
|---|---|
| `POST /api/agent-applications`, `PATCH …/[id]` | Apply, update, withdraw |
| `POST /api/admin/agent-applications/[id]` | Approve, request information, reject |
| `POST /api/admin/agents/[id]` | Suspend, revoke, reinstate, change areas |
| `PATCH /api/agent/profile`, `POST /api/agent/area-requests` | Profile, charge, new areas |
| `POST /api/mandates/[id]` | Owner confirms or declines; either side ends |
| `POST /api/settlements/[id]/payments`, `…/dispute` | Record and confirm payments, dispute |
| `POST /api/admin/settlements/[id]` | Resolve a dispute |
| Existing listing, contact, phone, viewing, agreement, tenancy routes | Accept the agent account where it is the manager |

All use the existing `handler()` (cross-site protection), `authedAs("agent")` and zod validation.

## 9. Security and trust

- Server enforces account, area, manager and mandate on every request.
- Application documents are private media: applicant and admins only.
- State changes check the current state first, so two admins or two tabs cannot overwrite each other.
- Rate limits: mandate SMS per agent and per owner number (stops SMS abuse), applications per user.
- Owner phone numbers entered by agents are used only for the mandate and the agreement; the owner can decline and block further requests.
- Reports gain reasons: charged more than shown, asked for money before a visit, not authorised by the owner.
- Reviews of agents (tenant and owner, after a settlement) are public, unlike the private tenant/owner reviews. Add in a later phase, with admin moderation.

## 10. Build plan

Each phase ships working, with tests in `tests/e2e/`.

| Phase | Scope | Done when |
|---|---|---|
| **0. Decisions** | Section 3 answered | Written into this document |
| **1. Apply and approve** | Application, documents, admin queue, agent profile, agent account and switching, empty dashboard | Only approved users can open `/agent`; every decision is audited |
| **2. Separate manager from owner** | `manager` field, migration, central permission module, no visible change | All existing end-to-end suites pass unchanged |
| **3. Agent listings** | Wizard in agent mode, area enforcement, mandate by SMS, public "managed by" | A listing outside approved areas is refused by the API; nothing goes live without the owner's confirmation |
| **4. Communication** | Enquiries, chat, phone, viewings routed to the agent; owner details hidden | Tests prove no tenant response contains the owner's phone |
| **5. Charges and settlement** | Fee settings, display, snapshot, agreement clause, settlement, payments, receipts, earnings | The amount owed always matches what the tenant was shown, applied to the agreed rent |
| **6. Oversight** | Disputes, suspension effects, reports, admin settlements, directory | Suspending an agent leaves no live listing or pending viewing |
| **7. Later** | Online fee payment (needs a gateway), agent reviews, team members for agencies, subscriptions | |

Phase 2 comes before any agent listing on purpose: changing who handles a record, while also adding new behaviour, is where permission bugs would hide.

## 11. Test checklist

- Unapproved, rejected, suspended users cannot reach agent pages or APIs.
- Agent cannot create, edit, resume or renew outside approved areas, including by calling the API directly.
- Listing stays hidden until the owner confirms; a stranger cannot confirm.
- Tenant, other agents and the owner cannot read a chat they are not part of.
- Fee: fixed, percentage, split, rounding, cap, change after enquiry, renegotiated rent.
- Exactly one settlement per signed agreement, even if the signing request repeats.
- Ending a mandate and suspending an agent pause listings and handle open viewings.
- Direct owner listings behave exactly as before.

## 12. Main risks

| Risk | Response |
|---|---|
| Agents list homes without permission | Owner confirmation by SMS, reports, revocation |
| Tenant and owner bypass the agent | Hide owner details, record viewings, disputes. Cannot be fully prevented |
| Hidden or inflated charges | Show before contact, snapshot, cap, seal in the agreement |
| Permission mistakes after splitting owner and manager | Phase 2 on its own, one permission module, full test run |
| Legal limits on brokerage | Legal review before launch |

## 13. As built

| Topic | Difference from the proposal above |
|---|---|
| Manager field | No stored `manager`. Records carry a nullable `agent`, and the person handling them is the agent where there is one, otherwise the owner (`lib/roles-on-record.ts`). Old records need no data migration |
| Agent screens | Enquiries and the pipeline are at `/agent/clients`; viewings and agreements use the shared `/viewings` and `/agreements` pages |
| Platform charge limit | Set by `AGENT_FEE_MAX_PERCENT`, not from the admin console |
| Owner confirmation | Needed again if the home is moved or the owner's share goes up |
| Ending an arrangement | A confirmed one returns the listing to the owner, paused, and cancels the agent's viewings and unsigned agreements. An unconfirmed one closes the listing |
| After move-in | The tenancy, rent and receipts stay between owner and tenant. "Agent keeps managing the tenancy" (6.5) is **not built** |
| Changing a quoted charge | An enquiry keeps the charge it was first shown. There is no flow for the payer to accept a different rate |
| Profile | No photo or response-time statistics |

**Not built:** online payment of charges (needs a payment gateway), public reviews of agents, agency team members, agent subscriptions.

**Before launch:** a lawyer's view on brokerage in Bangladesh and on the agent sections of the terms and privacy pages, and a real SMS gateway so owners receive the confirmation request.
