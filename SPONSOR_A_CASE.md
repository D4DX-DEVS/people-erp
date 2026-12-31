# Sponsor a Case

> **People ERP** — the case table on the public donation page, the sponsor form, partial sponsorships, Pay now / Pay later, and the admin tools behind them
> Companion to [ADMIN_REPORTS.md](./ADMIN_REPORTS.md) and [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)

---

## Table of Contents

1. [What It Does](#what-it-does)
2. [Visitor Journey](#visitor-journey)
3. [How Funding Is Counted](#how-funding-is-counted)
4. [Paying: Pay Now and Pay Later](#paying-pay-now-and-pay-later)
5. [Admin Guide](#admin-guide)
6. [Sponsorship Statuses](#sponsorship-statuses)
7. [Sponsor Numbers](#sponsor-numbers)
8. [Data Model](#data-model)
9. [API Reference](#api-reference)
10. [Concurrency & Data Integrity](#concurrency--data-integrity)
11. [Limits & Validation](#limits--validation)
12. [File Map](#file-map)
13. [Deployment Notes](#deployment-notes)
14. [Known Gaps](#known-gaps)

---

## What It Does

**Sponsor a Case** adds a table of individual cases (families or people who need help) to the public `/donate` page. Each case has an amount it needs. Visitors pick a case, fill in a short sponsor form, and pledge any amount up to what the case still needs. A case can have **many sponsors**. It shows **Sponsored** once their pledges together cover its amount.

After pledging, the sponsor chooses to **pay now**, through the Easebuzz online checkout, or to **pay later**, in which case the team contacts them. An online payment is linked to the pledge and marks it **Payment received** automatically.

Admins manage the table (columns, rows, paste from Excel) and the sponsorships (status, export to Excel/PDF) under **Website → Sponsor a Case** in the ERP.

The section is **off by default**. The donation page doesn't change until an admin turns it on.

---

## Visitor Journey

```
/donate
  └─ Sponsor a Case table
       ├─ each row: the admin's columns + Action column
       │     ├─ "Sponsor" button, or "Sponsored" badge when fully covered
       │     └─ progress bar · "₹X sponsored" · "₹Y left"
       └─ "Sponsor" → sponsor form (dialog)
             ├─ left: case summary + "₹X sponsored of ₹T · ₹Y still needed · N sponsors"
             ├─ right: sponsor no. (preview), name, mobile, email (optional), country, city, amount
             └─ Submit sponsorship
                   └─ pledge saved → "How would you like to pay?"
                         ├─ Pay now  → Easebuzz checkout (pre-filled, amount fixed)
                         │              └─ /donate/status?txnid=… → "Sponsor No. N is marked as paid"
                         └─ Pay later → "Submission successful"
```

- **Where the section sits:** above or below the campaign progress block, set by the admin.
- **Amount field:** filled in with what the case still needs. The sponsor can lower it but not raise it above that.
- **Live updates:** the table refreshes every minute and when the tab regains focus, so other people's pledges show without a reload. An open sponsor form follows the live row; refreshes don't overwrite an amount the visitor has typed.
- **Spam check:** a hidden `website` field catches form-filling bots. A submission with it filled in is rejected.
- **Privacy:** the public API never returns sponsors' names or contact details, only totals per case.

---

## How Funding Is Counted

Funding isn't stored on the table. It's **computed from the sponsorships** every time:

| Term | Meaning |
|---|---|
| **Target** | The number in the row's cell under the table's **amount column**, e.g. `₹12,00,000`, `48,000` or `Rs. 6000/-`. Commas and currency text are ignored. `null` if the column is unset or the cell has no number. |
| **Pledged** | The sum of the amounts of the row's **active** sponsorships (every status except *Cancelled*). Pledges count as soon as they're submitted; payment isn't required. [Offline payments](#offline-payments) count the same way. |
| **Remaining** | `target − pledged`, never below 0. |
| **Sponsored** (fully) | `remaining < ₹1`, because ₹1 is the minimum pledge. |

**Rules**

- **Amount limit:** a pledge may be at most the case's *remaining* amount. More is refused with `409 AMOUNT_TOO_HIGH`.
- **Fully sponsored cases:** no Sponsor button. A late submission gets `409 ALREADY_SPONSORED`.
- **Cases with no target** (no amount column, or an empty or non-numeric cell): the **first sponsor closes the case**, and no "left" figure is shown.
- **Cancelling or deleting a sponsorship** frees its share. The case reopens if it was full.
- **Reopening a cancelled sponsorship** works only if the case still has room for its full amount.
- **Editing the table** never removes a sponsorship. Rows keep their ids across saves, reordering and edits. A removed row's sponsorships stay listed with a copy of the case details as they were at submission (`caseDetails`).
- **Changing a row's amount** changes its target immediately. Lowering it below what's pledged makes the case fully sponsored. Existing pledges are not trimmed.

---

## Paying: Pay Now and Pay Later

The pledge is saved **before** the payment question, so the sponsor already has a sponsor number whichever option they choose.

### Pay now

What "Pay now" does depends on how the site takes payments, in this order:

1. **Online payment on (Easebuzz):** opens the donate dialog, retitled **"Pay your sponsorship"**.
   - The amount is **fixed** to the pledged amount, with no presets and no editing.
   - Name, phone and email (if given) are pre-filled from the sponsor form. Email is optional here too.
   - A PAN is still required above ₹50,000, as for any donation.
2. **Payment link set (Website Settings → Donation):** opens the link in a new tab. This payment is **not linked** to the pledge.
3. **Bank details shown:** scrolls to the bank / UPI card on the page. This payment is **not linked** either.
4. **None of these:** the question is skipped and the sponsor goes straight to "Submission successful".

### How an online payment is linked (Easebuzz)

1. The sponsor's browser sends `POST /api/easebuzz/initiate` with `sponsorship: <pledge id>`.
2. The API looks the pledge up in the same franchise. It charges **the pledge's amount**, ignoring the amount sent by the browser.
3. It refuses the payment if:
   - the pledge is unknown or belongs to another franchise → `404`
   - the pledge is cancelled → `409`
   - the pledge is already paid → `409`
4. The `EasebuzzTransaction` stores `sponsorship` and `sponsorNumber`.
5. When Easebuzz confirms success (browser redirect, webhook, or the status page's Transaction API check):
   - A **Donation** is created as for any online gift, so it counts towards the campaign progress. Its notes name the sponsor number.
   - The pledge gets `payment = { txnid, donation, amount, mode, paidAt }`, and its status becomes **Payment received**.
6. Only the **first** confirmed payment is recorded. Repeated callbacks change nothing.
7. If an admin **cancelled** the pledge while the sponsor was at checkout, the payment is still recorded on it, but its status stays *Cancelled*. The admin decides whether to reopen it.
8. Failed, cancelled or abandoned payments leave the pledge unchanged.

The status page (`/donate/status`) says *"Your sponsorship payment of ₹X was received. Sponsor No. N is marked as paid."* and lists the sponsor number.

### Pay later

Shows **"Submission successful"** with the sponsor number and amount. The pledge stays **New** until the team follows up and updates it.

### Offline payments

Money a sponsor paid for a case outside the gateway (cash, cheque, bank transfer) is recorded by the office with **Add offline payment** on the case. Example: a ₹10,00,000 case with ₹5,00,000 sponsored online and ₹2,00,000 paid offline shows **₹3,00,000 left**.

- It is saved as a sponsorship with `source: "offline"` and status **Payment received**, and takes the next sponsor number. The public table needs no special handling.
- It follows the same limit as a pledge: at most what the case still needs. To record more, cancel an unpaid pledge or raise the case's amount first.
- **If the sponsor already pledged on the website**, don't add an entry: set that pledge to *Payment received*, or the money counts twice. The form lists the case's unpaid pledges as a reminder.
- It counts towards **the case only**. The main campaign progress bar takes offline money from Donation Page → Other Contributions.

---

## Admin Guide

**Where:** ERP → **Website → Sponsor a Case** (`/website-sponsor-cases`). The Donation Page builder also links to it.

**Permissions:**

| Action | Permission |
|---|---|
| View the table and sponsorships, export | `website.read` or `website.write` |
| Edit the table, change a sponsorship's status, add or edit an offline payment | `website.write` |
| Delete a sponsorship | `website.delete` |

### Cases table tab

- **Section settings:**
  - **Show on the donation page** (on/off) and **position** (above or below the campaign progress)
  - **title**, **subtitle** and **Action column heading**
  - **Amount column**: the column whose figure is each case's target. With *none*, every case closes at its first sponsor.
- **Columns:** add, rename, align left/centre/right, reorder or remove. Up to 12. Renaming a heading keeps the data.
- **Rows:** add, edit in place, reorder or remove. Up to 1,000. Empty rows are dropped on save. Removing a row that has sponsors asks first and lists them.
- **Paste from Excel:** copy cells in Excel or Google Sheets and paste them into the dialog.
  - **With a heading row:** columns are matched by heading (case and spacing don't matter), and unknown headings become new columns.
  - **Without a heading row:** columns are matched by position.
  - **Empty table:** it takes the pasted headings as its columns.
  - **Rows are only ever appended.** Check them, then **Save** to publish.
- **Action column in the grid:**
  - **Fully sponsored** (green) or **Partly sponsored** (amber)
  - "₹X of ₹T · ₹Y left"
  - the first three sponsors (number, name, amount, status), then "+N more"
  - **Add offline payment** (saved cases that aren't fully sponsored): sponsor name, mobile (optional), amount, date received and an office-only note. It saves at once; the table's Save isn't needed.
- **Badges:** "N fully sponsored" and "N partly sponsored".

### Sponsorships tab

- **List:** newest first.
  - Filter chips with counts: All, New, Contacted, Payment received, Cancelled.
  - Search by name, mobile, email, city, country, case details or sponsor number.
  - Pledges paid online show **"Paid online"** under the status; offline payments show **"Paid offline"** and have an edit (pencil) button.
- **Status dropdown on each row:** New → Contacted → Payment received, or Cancelled (asks first).
- **Details dialog:** sponsor details, **Paid online** (amount, date, mode, Easebuzz reference), and the case as it read when the sponsor submitted.
- **Delete:** for spam or test records. It frees the pledge's share and can't be undone.
- **Export:** downloads the current filter and search as:
  - **Excel (.xlsx):** frozen header row with filters; IST dates; **Online payment** and **Offline payment** columns; then case columns, last updated by/at, and total rows (all, and excluding cancelled).
  - **PDF:** landscape A4, Malayalam-safe fonts; the status column shows "Paid online" or "Paid offline"; page numbers.

---

## Sponsorship Statuses

| Status | Counts towards the case? | Set by |
|---|---|---|
| `new` | Yes | Submission |
| `contacted` | Yes | Admin |
| `paid` (*Payment received*) | Yes | Admin, or automatically by a confirmed Pay now payment |
| `cancelled` | **No**: its share is free again | Admin |

An offline payment can only be `paid` or `cancelled`.

`active` is stored as a separate boolean (`status !== 'cancelled'`) and is what funding sums use.

---

## Sponsor Numbers

- One series per franchise, starting at **0** (0, 1, 2, …), from the atomic `counters` collection (key `sponsorship_<franchiseId>`).
- The form shows a **preview** of the next number (`GET /public/next-number`). The number is only taken on submit, so it can be higher if someone else submits first.
- **Numbers are never reused**, even after deletes.
- Refused submissions (validation, case full, amount too high) don't use up a number.
- If the counter document is lost, it restarts after the highest saved number.

---

## Data Model

### `SponsorCaseTable` (one per franchise)

| Field | Notes |
|---|---|
| `enabled` | Off by default |
| `position` | `above` / `below` the campaign block |
| `title`, `subtitle`, `actionHeader` | `''` = "Sponsor a Case" / none / "Action" |
| `amountColumn` | Column key whose cell is each case's target; `''` = none |
| `columns[]` | `{ key, label, align }`. `key` is stable; rows' cells are keyed by it |
| `rows[]` | `{ _id, cells: Map<columnKey, string> }`. `_id` is kept across saves; sponsorships point at it |

### `Sponsorship`

| Field | Notes |
|---|---|
| `source` | `website` (default; older records have none) or `offline` |
| `sponsorNumber` | Unique per franchise |
| `row` | The case's `SponsorCaseTable.rows._id` |
| `caseDetails[]` | `{ label, value }`: the row as it read when the sponsor submitted |
| `name`, `mobile`, `email`, `country`, `city` | Sponsor details (email optional, `''` when left blank, lower-cased; mobile digits only). Offline payments need only the name |
| `amount` | The pledge, rounded to paise |
| `status`, `active` | See [statuses](#sponsorship-statuses) |
| `payment` | `{ txnid, donation, amount, mode, paidAt }`, set by a confirmed Pay now payment |
| `receivedOn`, `note` | Offline payments only: date received, office-only note |
| `handledBy` | Admin who last changed the status, or who added or edited the offline payment |
| `ipAddress` | Submitter's IP |

Indexes: `{ franchise, sponsorNumber }` unique; `{ franchise, row, active }` for funding sums; `{ franchise, createdAt }`.

### `EasebuzzTransaction` additions

`sponsorship` (ObjectId, default `null`) and `sponsorNumber`, set only for Pay now payments.

---

## API Reference

All routes are under `/api/sponsor-cases`. The franchise comes from the tenant resolver; admin routes also accept the cross-franchise filter.

### Public

| Method & path | Purpose |
|---|---|
| `GET /public` | The table, or `null` when off. Each row: `{ _id, cells, target, pledged, remaining, sponsorCount, sponsored }` |
| `GET /public/next-number` | `{ sponsorNumber }`, a preview only |
| `POST /public/sponsor` | Body: `{ rowId, name, mobile, email, country, city, amount, website? }`. `201` → `{ _id, sponsorNumber, name, amount, rowId, funding }` |

`POST /public/sponsor` errors:

| Status | `code` | When |
|---|---|---|
| 400 | (with `field`) | Validation failed, or the honeypot was filled |
| 404 | `CASE_NOT_FOUND` | The row is no longer in the table |
| 404 | (none) | The section is turned off |
| 409 | `ALREADY_SPONSORED` | The case is fully sponsored |
| 409 | `AMOUNT_TOO_HIGH` | The amount is more than remaining (`field: "amount"`, `data` = the case's funding) |
| 503 | `CASE_BUSY` | The case lock couldn't be taken within 5 s; try again |

### Admin (authenticated)

| Method & path | Permission | Purpose |
|---|---|---|
| `GET /` | `website.read`/`write` | `{ table, exists, funding }`. `funding` maps every saved row's id → funding + `sponsors[]` (active sponsorships) |
| `PUT /` | `website.write` | Save settings, columns and rows (rows must come with columns) |
| `GET /sponsorships?page&limit&status&q` | `website.read`/`write` | `{ items, counts, pagination }` |
| `GET /sponsorships/export?format=xlsx\|pdf&status&q` | `website.read`/`write` | File download (same filter as the list) |
| `POST /sponsorships/offline` | `website.write` | `{ rowId, name, mobile?, amount, receivedOn?, note? }`. `409` if the case has no room for it |
| `PUT /sponsorships/offline/:id` | `website.write` | Same fields without `rowId`, all replaced. A larger amount needs room on the case (`409`) |
| `PATCH /sponsorships/:id` | `website.write` | `{ status }`. Reopening a cancelled pledge returns `409` if the case has no room |
| `DELETE /sponsorships/:id` | `website.delete` | Delete; frees its share |

### Easebuzz (related)

| Method & path | Change |
|---|---|
| `POST /api/easebuzz/initiate` | Optional `sponsorship` id → amount forced to the pledge; `404`/`409` as above |
| `GET /api/easebuzz/status/:txnid` | Adds `sponsorNumber` (or `null`) |

---

## Concurrency & Data Integrity

- **No overshooting:** "is there room for this pledge?" and the insert run under a **per-case lock**.
  - The lock is a lease document in `counters` (`sponsorcase_lock_<rowId>`, `seq` = lease expiry in ms).
  - A lease lasts 10 s. Waiters retry for up to 5 s and then get `503 CASE_BUSY`.
  - A crashed holder's lease just runs out. The lock works across several API instances.
  - Verified: 10 simultaneous ₹5,000 pledges on a ₹30,000 case → exactly 6 accepted, ₹30,000 total.
- **Reopening a cancelled pledge, and adding or editing an offline payment,** take the same lock.
- **Payment callbacks are idempotent.** The browser redirect and the webhook can race: the Donation uses an idempotency key, and the pledge is only marked if it has no payment yet. Marking happens before the transaction is saved, so a failure is retried by the next callback or status check.
- **Index migration:** the first version allowed one sponsor per case through a partial unique index, `one_active_sponsor_per_case`. Mongoose never drops an index removed from a schema, so `api/src/config/database.js` drops it at startup. This is a no-op once dropped.

---

## Limits & Validation

| Item | Limit |
|---|---|
| Columns | 12 |
| Rows | 1,000 |
| Cell text | 2,000 characters |
| Name | 2–120 characters |
| Mobile | 7–15 digits, optional `+`; spaces, brackets and dashes removed |
| Email | Optional; if given, standard format, up to 160 characters |
| Country / city | 2–80 characters |
| Pledge | At least ₹1, at most the case's remaining amount (and a ₹1,000-crore sanity cap); rounded to paise; `5,00,000`-style text is rejected |
| Online payment | ₹1 – ₹99,99,999 per Easebuzz transaction; PAN required above ₹50,000 |

---

## File Map

**API (`api/src`)**

| File | Role |
|---|---|
| `models/SponsorCaseTable.js` | Table settings, columns, rows |
| `models/Sponsorship.js` | Pledges, statuses, `payment` |
| `models/EasebuzzTransaction.js` | `sponsorship`, `sponsorNumber` link |
| `controllers/sponsorCaseController.js` | Public and admin endpoints, funding (`pledgesByRow`, `fundingOf`), case lock (`withCaseLock`), sponsor numbers |
| `controllers/easebuzzController.js` | Pay now link in `initiate`; `markSponsorshipPaid` on success |
| `services/sponsorshipExportService.js` | Excel (exceljs) and PDF (pdfkit) exports |
| `routes/sponsorCaseRoutes.js` | Routes and permissions |
| `config/database.js` | Drops the old unique index at startup |

**Website / ERP (`erp/src`)**

| File | Role |
|---|---|
| `pages/site/DonatePage.tsx` | Places the section; wires Pay now to the checkout, link or bank details |
| `components/site/SponsorCasesSection.tsx` | Public table and funding meter |
| `components/site/SponsorCaseDialog.tsx` | Sponsor form → pay now / pay later → confirmation |
| `components/site/OnlineDonateDialog.tsx` | Easebuzz checkout form ("Pay your sponsorship" mode) |
| `pages/site/DonationStatus.tsx` | Payment result page |
| `pages/WebsiteSponsorCases.tsx` | Admin page (tabs) |
| `components/site/SponsorCaseTableEditor.tsx` | Columns and rows editor |
| `components/site/SponsorCasePasteDialog.tsx` | Paste from Excel |
| `components/site/OfflineSponsorDialog.tsx` | Add / edit an offline payment |
| `components/site/SponsorshipsList.tsx` | Sponsorships list, details, status, export |
| `types/sponsorCase.ts` | Shared types, labels, `fundedPercent` |
| `lib/api.ts` | `sponsorCases` and `onlinePayments` clients |
| `lib/countries.ts` | Country list for the form |

---

## Deployment Notes

- **Deploy the API and the website together.**
  - With a new website and an old API, the funding meter doesn't show and Pay now payments aren't linked.
  - With an old website and a new API, partly sponsored cases still show "Sponsor" and pledges above the remaining amount are refused with a message.
- **Startup migration:** the API drops `one_active_sponsor_per_case` on startup. It was dropped from the live database on 9 Dec 2026, when a local API pointed at it was started.
- **Online payment:** Pay now uses the same Easebuzz setup as the Donate button (keys and per-franchise enablement). The webhook URL in the Easebuzz dashboard must stay configured so payments are confirmed even when the sponsor closes the browser.
- **Testing:** the local API's `.env` points at the live database. Test sponsor flows against a throwaway MongoDB, and stub Easebuzz rather than starting real payments.

---

## Known Gaps

- **Pledges are counted before payment.** A sponsor who never pays keeps the case's share until an admin cancels the pledge. There is no automatic expiry or reminder.
- **No confirmation email or SMS** is sent to the sponsor. The team contacts them from the list.
- **Partial online payment isn't supported.** Pay now charges the full pledge, and only the first confirmed online payment is recorded on it.
- **Pledges above ₹99,99,999** can't use Pay now; Easebuzz has a per-transaction ceiling.
- **Payment link and bank transfer** payments aren't linked to the pledge. Mark the pledge *Payment received* by hand, or add an [offline payment](#offline-payments) if there was no pledge.
- **The sponsor number shown on the form is a preview.** It can change if another sponsor submits first. The confirmation shows the final number.
