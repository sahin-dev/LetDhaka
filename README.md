# ToLet Dhaka — MVP

A rental marketplace for Dhaka. Building owners post To-Let listings in a few minutes, or let an approved agent handle the home for them. Tenants get a search and a personalized feed based on location, budget and household type. It implements the **Must (MVP)** requirements from the SRS (*SRS — Dhaka To-Let Platform*).

Stack: **Next.js 16 (App Router, Turbopack) · MongoDB + Mongoose · Tailwind CSS v4 · Leaflet/OpenStreetMap · zod · jose**.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000  (add `-- --port 3100` for another port)
```

You don't need to install MongoDB or set any environment variables. When `MONGODB_URI` is unset, `npm run dev` starts a local MongoDB on port 27027. The data is stored in `.mongo-data/`. On first start the database is filled with demo data: 64 listings across 33 areas, plus users, chats and reports.

### Demo accounts

You log in with a phone number and an OTP. In development the OTP is shown on the login screen and no SMS is sent. The login page also has one-click demo buttons.

| Role | Phone | What to try |
|---|---|---|
| Tenant | 01711000002 | *For you* feed, saved homes and searches, chat with an owner, a confirmed visit in *Viewings* |
| Landlord | 01711000001 | Dashboard with one listing in each state, posting wizard, leads, a viewing request to answer, *Prepare rental agreement* from the chat with Tanvir |
| Agent | 01711000007 | Habib Properties: agent dashboard, homes managed for two owners, enquiries, earnings |
| Admin | 01700000000 | Admin console: an overdue scam report and flagged chat message from Kamal Hossain, listings, users, the activity log |

Any other valid BD mobile number creates a new account.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Local MongoDB (if needed) + Next.js dev server |
| `npm run dev:next` | Next.js dev server only (bring your own `MONGODB_URI`) |
| `npm run seed` | Drop the database and reload the demo data (run while `dev` is running, or with `MONGODB_URI`) |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` / `npm run lint` | `tsc --noEmit` / ESLint |
| `npm run test:e2e` | End-to-end checks in `tests/e2e/`. Needs `npm run dev` running; writes to the local database and cleans up |

## Deploying

1. Set `MONGODB_URI` and `SESSION_SECRET` (the server will not start without them), plus the other variables in `.env.example`. It logs the ones still missing.
2. Either `npm run build && npm start`, or build the container: `docker build --build-arg NEXT_PUBLIC_SITE_URL=https://your.domain -t tolet-dhaka .`
3. Put it behind an HTTPS reverse proxy that sets `X-Real-IP` or overwrites `X-Forwarded-For`; the per-IP limits rely on it.
4. Point the uptime monitor at `/api/health`.

Before real users: connect an SMS gateway (`lib/sms.ts`) and back up the database, which also holds the uploaded photos.

## Environment

Copy `.env.example` to `.env.local`. Every variable is optional in development.

| Variable | Notes |
|---|---|
| `MONGODB_URI` | Required in production (e.g. MongoDB Atlas). |
| `SESSION_SECRET` | **Required in production.** 32+ random characters; signs the session cookie. |
| `ADMIN_PHONES` | Comma-separated `+8801…` numbers that get the admin role when they log in. |
| `SMS_PROVIDER_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` | SMS gateway for OTPs. When unset, the code is logged and shown on screen (dev only). |
| `SMS_LOG_ONLY` | Without a gateway, production refuses to send codes. Set `true` on staging only, to write them to the server log instead. |
| `AUTO_SEED` | Seed an empty database on first connect. Defaults to on in dev and off in production. |
| `FREE_LISTING_LIMIT` | Active listings allowed per owner on the free plan (default 3). Homes listed by approved agents do not count. |
| `AGENT_FEE_MAX_PERCENT` | Highest charge an agent may set, as a percentage of one month's rent (default 100). |
| `AGREEMENT_SEAL_SECRET` | Key for the HMAC seal on signed agreements. Falls back to `SESSION_SECRET`. Set it once and never rotate it without re-sealing, or old agreements will fail verification. |
| `PAYMENT_PROVIDER` | Set when a real gateway (SSLCommerz, bKash) is wired into `lib/payments.ts`. Without it, ToLet Plus checkout is a free demo in development and disabled in production. `ALLOW_DEMO_PAYMENTS=true` forces demo mode (staging only). |
| `NEXT_PUBLIC_SITE_URL` | Public URL of the site, used in metadata, `robots.txt` and `sitemap.xml`. Set it in production. |
| `IDENTITY_SECRET` | Key that encrypts National ID numbers. Falls back to `SESSION_SECRET`. Set it once; rotating it makes stored numbers unreadable to admins. |
| `SUPPORT_CONTACT` | Email or phone shown on `/terms` and `/privacy`. Set it in production: the privacy page invites requests. |
| `ALLOWED_ORIGINS` | Extra origins allowed to make cookie-authenticated API calls. Same-origin requests are always allowed; other browser origins get 403 (CSRF protection). |

## What's in the MVP

**Tenants**
- Search by area (English or Bangla names), with filters for rent, unit type, beds, household eligibility, facilities, furnishing, gas and move-in month. Results show as a list or on a split map with price pins. Sort by newest, price or best match.
- **Personalized feed** (*For you*). It ranks homes by budget, preferred areas or commute to the workplace, household fit, must-have facilities, freshness and listing quality. Each card says why it matched, e.g. "Within budget · ~13 min to Gulshan".
- Listing page with a photo gallery and the full monthly cost (rent + service charge + utilities). It also shows advance and deposit terms and an approximate map location: the exact pin is offset about 150 m, and the house number is shared only in chat.
- Contact the owner with a short structured enquiry (household, occupation, move-in month). The phone reveal is rate-limited.
- In-app chat with quick replies and scam-message warnings.
- Saved homes, saved searches with new-match alerts, notifications, and reporting a listing.

**Landlords**
- A 6-step posting wizard that saves a draft automatically and shows a live preview. Photos are compressed in the browser and can be reordered, with a cover photo.
- A dashboard with views, saves and enquiries. Owners can pause, resume, mark as rented (other enquirers are told automatically), renew, edit or delete a listing.
- Listings expire after 30 days unless the owner confirms the home is still available.

**Trust & moderation**
- Automatic checks on every new listing: too few photos, advance-fee scam wording, a price far from the area median, and photos already used by another owner. Clean listings go live at once; flagged ones wait in the admin review queue.
- Two "already rented" reports pause a listing automatically. Chat messages with scam wording warn the recipient and go to the admin queue. See *Admin console* below.

## Viewings, agreements and private reviews

**Viewings** (`/viewings`). Each listing has weekly viewing hours (days, time window, slot length in Dhaka time). Tenants book a free slot from the listing page or the chat. The owner confirms, declines or suggests another time, and the tenant accepts. Each step is posted in the chat as a system message, and confirming moves the lead to *Visit scheduled*. After the time passes, the owner can still mark a confirmed visit done.

**Viewing queue.** Tenants see how many people have an open viewing request for a home and their own place in line (ordered by when each person first asked), on the listing page and in Viewings. Owners see the same count per listing on the dashboard.

**Rental agreements** (`/agreements`). From the dashboard (`/agreements/new`) or from a chat, the owner prepares an agreement pre-filled from the listing and a template of standard clauses, all editable. The flow is draft → sent → (changes requested) → accepted → both sign → executed. Protection against changes works in three layers:
1. When the tenant accepts, the terms are hashed (SHA-256) and the model refuses any further change to them, both through `save()` and through query updates.
2. Each signature requires the signer's name as written in the agreement and a fresh SMS code. It records the hash of the text that was signed, plus the time, IP and device.
3. After both signatures, an HMAC seal over the hash and the signatures is stored. Every view re-verifies it and shows *Verified* or *Integrity check failed*, so edits made directly in the database are detected.

A dashboard draft can be prepared before choosing the tenant; the owner then picks someone who enquired, or adds anyone by phone number (an account is created for that number). Tenants never see a draft until it is sent.

Signed agreements can be printed or saved as PDF. The template is not legal advice. Registration in Bangladesh may still need stamp paper.

**From signed to rented** (`lib/tenancy.ts`). When the second signature lands, a *tenancy* is created and the listing becomes **Rented**: it leaves search, every other enquirer is told in their chat, their open viewings are cancelled and any competing agreement for the home is cancelled. A second tenancy cannot be signed for a home while one is active.

**My home** (`/my-home`). The tenant sees the home they rent, the next rent due date, the fixed term, the notice period, the signed agreement and the owner's contact. Either party can give notice with a move-out date. A date shorter than the agreed notice needs explicit confirmation. Once the move-out date arrives, either party confirms the move-out and the tenancy ends. The owner can relist the home as soon as notice is given (available from the move-out date), but not during an active tenancy. Owners manage tenancies from the dashboard.

**Verification** (`/account`). Phone numbers are verified by the login code. For National ID, the user enters the NID number and date of birth and uploads photos of the card, stored privately (only the uploader and admins can open them). The number is encrypted with AES-256-GCM; only the last four digits are kept in clear. Admins approve or reject from the admin console. Phone and ID status appear to the other party in chats, viewing requests, agreements and the dashboard, next to the private reviews.

**Private reviews and ToLet Plus** (`/plans`). Reviews are double-blind:
- Only the two parties to a signed agreement can review each other, once, after the tenancy starts. Reviews cannot be edited.
- The person reviewed never sees reviews about them or who wrote them.
- Owners on *ToLet Plus for owners* see a tenant's record only after that tenant contacts them, books a viewing or signs with them.
- Tenants on *ToLet Plus for tenants* see an owner's record on that owner's listings.
- Without a plan, people see only how many reviews exist.

## Accounts: tenant, owner and admin

One login (one mobile number) has a **tenant account**, once opened an **owner account**, and once approved an **agent account**. The person works in one at a time and switches from the account menu; the choice is saved on the user (`activeRole`). **Admin accounts are admin-only**: they see only the admin console and cannot switch.

- `lib/account-mode.ts` defines the accounts. `modeOf(user)` returns `admin` for any user with the admin role, otherwise the saved tenant or owner choice.
- Pages: `requireMode("tenant" | "landlord" | "admin", path)` for single-account pages, `requireMember` for pages both have (messages, viewings, agreements, profile), and `requireSide` for a record the user is a party to. Opening a page from the other account goes to `/switch`, which explains the change and switches with one tap.
- APIs: `authedAs(mode)`, `authedMember()` and `assertMode(user, side)` in `lib/api.ts` enforce the same rules on the server. The menus only hide links; the server is what refuses the request.
- Shared pages show one side only. The owner inbox is titled "Enquiries", viewings and agreements are filtered, and each account sees only its own plan.
- Every notification has an `audience` (`tenant`, `landlord` or `any`). The bell shows the current account's notifications and counts the other account's unread ones on the switcher. Notifications created before this change are tagged once, at startup, by `lib/migrations.ts`.
- Demo logins: Rahim (01711000001) opens in his owner account, Tanvir (01711000002) in his tenant account, and the admin (01700000000) is admin-only.

## Agents

Anyone with a verified phone and National ID can apply at `/become-agent`; agencies also give a trade licence. An admin approves all or some of the areas applied for. The approved person gets a separate **agent account** (`/agent`). The design and the decisions behind it are in [docs/agent-feature-guideline.md](docs/agent-feature-guideline.md).

- **Areas.** An agent can list, edit, resume or renew a home only in an approved area. The server checks it, not just the form.
- **Owner permission.** The agent enters the owner's name and mobile. The owner signs in with a code, sees the home and the charge, and confirms or declines at `/mandates/[id]`. Nothing goes live before that. Moving the home or raising the owner's share asks them again. The owner can end the arrangement at any time.
- **Contact only through the agent.** Enquiries, chat, phone reveal and viewings go to the agent. The owner sees counts, not chats, and their number is not shown to tenants while the arrangement lasts.
- **Charge.** Fixed, or a percentage of one month's rent, paid by the tenant, the owner or both, up to a platform maximum. It is shown before contact, fixed for each enquiry at the first message, written into the signed agreement and turned into one *charge record* (`/settlements/[id]`) when both sides have signed. Payments are made directly and confirmed by the agent; either side can dispute and an admin decides.
- **After move-in** the tenancy, rent and receipts are between the owner and the tenant.
- **Who handles a record.** Listings, chats, viewings and agreements carry a nullable `agent`; the person handling it is the agent where there is one, otherwise the owner. Use `lib/roles-on-record.ts` instead of comparing ids inline.

## Admin console

`/admin` is the only area an admin account can open. A sidebar with live queue counts groups it into queues, management and records. A count turns red when an item is past its response target (`ADMIN_SLA_HOURS` in `lib/constants.ts`).

| Section | What it does |
|---|---|
| Overview | Queue sizes and ages, marketplace numbers (members, live listings, enquiries and viewings against the week before, signed agreements, ToLet Plus revenue), 30-day charts of new listings and sign-ups, listings by status, recent decisions |
| Listing review | Flagged listings, oldest first, with the owner's track record (earlier rejections, reports on their listings, ID status). Approve, or reject with a reason |
| Reports | Open reports grouped by listing, scam reports first. One decision (dismiss, pause or remove) closes every report on the listing, and each reporter hears the outcome |
| ID checks | Card photos and details, with a warning when the account name differs from the card. The NID number is masked; **Show** decrypts it and writes the view to the activity log |
| Flagged messages | Only the flagged chat message, with the trigger words highlighted. Phone numbers typed in agent chats appear here too, without warning either side. Mark it a false alarm, or suspend the sender |
| Agent applications | Documents, ID status and history. Approve some or all areas, ask for more, or reject with a reason |
| Agent charges | Disputed charges: uphold, lower, waive or void, with a reason everyone on the charge sees |
| Agents | Areas, area requests, record of owner refusals, reports and disputes. Suspend, restore or withdraw approval |
| Listings | Search every listing by title, road, owner or agent phone, or ID, and filter by status (including *Held*) and area. Pause, take down or reinstate |
| Users | Search members by name or phone, and filter by account, status and ID status. A member page shows activity, reports, listings, reviews, subscriptions and admin history, with suspend and restore |
| Reviews | Hide a review that breaks the rules, or restore it. Hidden reviews no longer count towards ratings |
| Activity log | Every admin decision with who, when, what and the reason, filterable by type and admin |

Rules the console enforces:
- **Every decision is recorded** in `AdminAction`, an append-only collection; the model refuses updates and deletes. Anything that affects someone requires a reason, which is shown to the owner where relevant.
- **Holds.** When ToLet Dhaka pauses, rejects or takes down a listing, it is held (`moderation.hold`). The owner cannot resume it, and editing it sends it back to the review queue, even if the automatic checks pass. Only an admin can reinstate it.
- **Suspension** signs the member out at once and pauses their live and pending listings. It cancels their upcoming viewings and warns the other person not to send money. Restoring the account lifts the suspension hold, but the listings stay paused until the owner resumes them. Admin accounts and your own account cannot be suspended from the console.
- **Stale screens are safe.** Each decision checks the record's current state, so a second admin acting on the same item gets a "refresh" message instead of overwriting the first decision.
- APIs live under `/api/admin/*` and use `authedAdmin()` from `lib/admin.ts`. Like every other write, they reject cross-site requests.

## Bangladesh compliance: receipts, police form, advance limit

- **Rent and receipts** (`/tenancies/[id]`). The owner records a payment (cash, bKash, Nagad, Rocket, bank, cheque) and a numbered receipt is issued at once, numbered per owner per year (`2026/0001`). A tenant can report a payment with its transaction ID; the receipt is issued when the owner confirms, or the tenant is told it did not arrive. Receipts are bilingual, carry the amount in words (lakh/crore) and cannot be edited: the stored record is the owner's counterfoil. This follows section 13 of the Premises Rent Control Act 1991 (a signed receipt for every payment, counterfoil kept; section 27 fines the landlord twice the amount for not giving one).
- **Income-year statement** (`/tenancies/[id]/statement?year=2025`). Every receipt from 1 July to 30 June on one page, for the tenant's tax return or house-rent claim and the owner's rental income.
- **Tenant information form for the police** (`/tenancies/[id]/police-form`). The tenant fills in the form the Dhaka Metropolitan Police ask landlords to file (addresses, profession, NID or passport, household members, house help, driver, previous landlord, emergency contact). It is stored encrypted as one blob (`sealJson` in `lib/identity.ts`) and only the two parties can open it. The owner prints the bilingual copy, files it at the thana and records the date; an update by the tenant asks the owner to file again.
- **Advance limit.** Section 10 of the Act limits advance rent to one month unless the Rent Controller approves. The listing wizard and the agreement editor show this when more is asked; it is not blocking, because market practice differs.
- **Nearest landmark** on listings, because Dhaka addresses are found by landmark.

## Production checklist

- Set `MONGODB_URI`, `SESSION_SECRET`, `NEXT_PUBLIC_SITE_URL`, the SMS gateway and `ADMIN_PHONES`. Set `AGREEMENT_SEAL_SECRET` and `IDENTITY_SECRET` once.
- `npm run build && npm start`. Every page renders per request; demo data is never seeded in production unless `AUTO_SEED=true`.
- `GET /api/health` returns 200 when the app can reach MongoDB, for the load balancer or uptime monitor.
- Security headers (frame denial, nosniff, referrer policy, permissions policy, HSTS in production) are set in `next.config.ts`; API responses are `no-store`.
- Wire a payment gateway into `lib/payments.ts` before selling ToLet Plus.
- Have a lawyer review `/terms` and `/privacy`. They describe what the code does but are not legal advice, and there is no self-service account deletion yet.
- Set `SUPPORT_CONTACT`.
- Move photos from GridFS to object storage (S3/R2) when traffic grows.

## Architecture

```
src/
  app/                 pages (server components) + client islands, and /api route handlers
    api/               REST endpoints: auth, listings, uploads, media, conversations, saved-searches, notifications, admin
  components/          UI kit (ui.tsx), header, listing cards, map (Leaflet, client-only), gallery
  lib/
    db.ts              cached Mongoose connection + dev auto-seed
    models.ts          User, Otp, Listing, Conversation, Message, Report, SavedSearch, Notification,
                       Viewing, Subscription, Agreement, Review
    schedule.ts        viewing slots in Dhaka time
    agreements.ts      agreement template, canonical hashing, seal and verification
    trust.ts           subscriptions and who may see which reviews
    conversations.ts   system messages in chat for viewing/agreement events
    payments.ts        payment adapter (demo until a gateway is connected)
    listings.ts        search query builder, match scoring, moderation, lifecycle
    filters.ts         URL <-> filter helpers (safe for client components)
    areas.ts           33 Dhaka areas with Bangla names, coordinates and aliases
    auth.ts            phone-OTP sessions (JWT in httpOnly cookie)
scripts/dev.mjs        starts a local MongoDB when MONGODB_URI is unset, then `next dev`
```

- **Search** uses a `2dsphere` index on the listing location for radius and map queries, and a text index for keywords.
- **Photos** are stored in MongoDB GridFS and served from `/api/media/[id]` with long-lived caching. For production, swap this for S3 or R2 behind a CDN.
- **Sessions:** after OTP verification, a signed HS256 JWT is set in an httpOnly, SameSite=Lax cookie. OTPs are hashed, expire after 5 minutes, and are rate-limited.

## Deliberately deferred (SRS release 2 and later)

- Bangla UI toggle. Bangla area names and search already work.
- Real-time chat over WebSockets. The MVP polls every 4 seconds.
- NID / eKYC verification for owners, and masked calling.
- A real payment gateway for ToLet Plus (the adapter is in `lib/payments.ts`), boosted listings, online payment of agent charges, public agent reviews, agency team members and agent subscriptions.
- Calendar invites and SMS reminders before viewings.
- Production SMS gateway wiring. The adapter exists in `lib/sms.ts`.
- Building → unit modelling for owners with many flats.
- Scheduled jobs for expiry and alerts. These currently run on read and write.
- Object storage and an image CDN.
