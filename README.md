# BookNest — Digital Public Library & Book Exchange System

BookNest is a Next.js 16 + TypeScript + Supabase platform for managing public library catalogs, donor records, book donations, circulation (borrowing/returns), peer book exchanges, and role-based user governance.

## Architecture & Role Hierarchy

All API endpoints enforce authentication and role-based access control via `requireApiAuth(maxRoleLevel)` in [`src/lib/auth.ts`](src/lib/auth.ts) and strict payload validation via [`src/lib/validation.ts`](src/lib/validation.ts).

| Role Level | Role Name   | Capabilities |
| ---------- | ----------- | ------------ |
| `1`        | Admin       | Full system governance, user provisioning (`/api/users`), plus all Coordinator & Member actions |
| `2`        | Coordinator | Donor mutations, donation adjustments, borrow status transitions, exchange completion |
| `3`        | Librarian   | Catalog viewing, donation logging, borrowing & exchange participation |
| `4`        | Volunteer   | Catalog viewing, donation logging, borrowing & exchange participation |
| `5`        | Member      | Browse dashboard/catalog, log donations, submit pending borrow requests, propose exchanges |

---

## REST API Reference

### 1. Dashboard & Catalog
- **`GET /api/dashboard`** (`requireApiAuth()`)
  - Returns KPI counts (`totalDonors`, `donatedToday`, `activeBorrowings` with status in `[1, 3]`, `completedExchanges` with status `1`) and copy availability aggregated across all 8 `BOOK_CATEGORIES`.
- **`GET /api/books`** (`requireApiAuth()`)
  - Returns paginated catalog books enriched with `donor_name` from `donors`.
  - Supports query parameters: `category`, `search`, `donor_id`, `available_only=true`, `page`, `limit`.

### 2. Donors & Donations
- **`GET /api/donors`** (`requireApiAuth()`)
  - Lists donors with computed `previous_donation` dates derived from `donations`.
- **`POST /api/donors`** (`requireApiAuth(2)`)
  - Validates `DONOR_TYPES`, `email`, and `phone`; prevents duplicate donor emails.
- **`GET / PATCH / DELETE /api/donors/[id]`** (`GET`: authenticated; `PATCH` / `DELETE`: `requireApiAuth(2)`)
  - Updates donor details while preserving computed `previous_donation`, or safely blocks deletion (`409`) if referenced by donations or catalog books.
- **`GET / POST /api/donations`** (`requireApiAuth()`)
  - Logs a donation with validated `quantity` (`1–500`) and ISO `donation_date`.
  - Either creates a new row in `books` (`total_copies = available_copies = quantity`) or atomically increments stock on an existing `book_id` before recording in `donations` and syncing `donors.previous_donation`.
- **`GET / PATCH / DELETE /api/donations/[id]`** (`GET`: authenticated; `PATCH` / `DELETE`: `requireApiAuth(2)`)
  - Adjusts or reverses catalog stock atomically when modifying or deleting a donation record.

### 3. Borrowing & Exchanges Circulation
- **`GET / POST /api/borrow`** (`requireApiAuth(5)`)
  - Members see their own borrow records; Coordinators/Admins see all records with filtering.
  - Non-staff borrow submissions are forced to `status = 0` (`Pending`) for the authenticated member.
  - Validates `due_date >= issue_date`.
- **`GET / PATCH / DELETE /api/borrow/[id]`** (`GET`: owner or `requireApiAuth(2)`; `PATCH` / `DELETE`: `requireApiAuth(2)`)
  - Status codes: `0 = Pending`, `1 = Issued`, `2 = Returned`, `3 = Overdue`.
  - **Real-time stock synchronization**:
    - Transitioning into `[1, 3]` atomically checks `available_copies > 0` (returns `409` if empty) and decrements `available_copies`.
    - Returning (`2`) or reverting out of `[1, 3]` restores `available_copies`, strictly capped at `total_copies`.
- **`GET / POST /api/exchanges`** (`requireApiAuth()`) & **`GET / PATCH / DELETE /api/exchanges/[id]`**
  - Manages `book_exchanges` (`0 = Proposed`, `1 = Completed`, `2 = Cancelled`) linking `offered_book_id` and `requested_book_id`.
  - Prevents self-exchange (`offered_book_id === requested_book_id`), restricts completion (`1`) to Coordinators/Admins (`requireApiAuth(2)`), and verifies `requested_book.available_copies > 0` on completion.

### 4. Admin Governance
- **`GET / POST /api/users`** (`requireApiAuth(1)`) & **`GET / PATCH / DELETE /api/users/[id]`** (`requireApiAuth(1)`)
  - Provisions Auth + profile users via `createAdminClient()` without mutating the caller's session, manages `role_level` / `is_active`, and prevents self-demotion, self-deactivation, or self-deletion.

---

## Database Setup

1. Create a Supabase project.
2. Open the **SQL Editor** in Supabase and run [`docs/library_schema.sql`](docs/library_schema.sql).
3. Verify that all tables (`users`, `donors`, `books`, `donations`, `borrow_records`, `book_exchanges`) and Row Level Security policies are active.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Populate NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY

# 3. Run typecheck, unit tests, and development server
npm run typecheck
npm test
npm run dev
```

---

## Vercel Deployment

[`vercel.json`](vercel.json) configures Next.js framework detection, build settings, and API security/no-store cache headers.

Configure the following Environment Variables in **Vercel Project Settings → Environment Variables** (for Production, Preview, and Development):

| Variable                               | Visibility  | Description |
| -------------------------------------- | ----------- | ----------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Public      | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public      | Supabase publishable/anon key |
| `SUPABASE_SECRET_KEY`                  | Server-only | Supabase service-role secret key (never expose to browser) |

---

## Contributors

| Contributor | GitHub | Scope |
| ----------- | ------ | ----- |
| **vishwajitup** | [@vishwajitup](https://github.com/vishwajitup) | Repository Owner, Core Architecture, Auth & Frontend Portal |
| **shradha1329** | [@shradha1329](https://github.com/shradha1329) | Member 3 — Library REST APIs, Copy Stock Sync, User Governance, Schema Docs & Vercel Config |
