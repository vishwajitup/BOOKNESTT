# THIS IS OUR PROJECT COMPLETE OVER VIEW
# BookNest — Digital Public Library and Book Exchange System

BookNest is a web-based platform enabling community members, students, professors, coordinators, and administrators to manage book donations, catalog inventory, borrowing requests, returns, and peer book exchanges.

## Tech Stack
- **Frontend / Full-Stack Framework:** Next.js 16 (`src/app`), React 19, TypeScript, Lucide Icons
- **Authentication & Database:** Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`)
- **Deployment:** Vercel

## Project Structure
- `src/app/` — App Router pages (`login`, `borrow`, `donations`, `donors`, `exchanges`, `users`) and REST API routes (`src/app/api/*`)
- `src/components/` — Client views and UI shell (`AppShell`, `DashboardClient`, `BorrowClient`, `DonationsClient`, `DonorsClient`, `ExchangesClient`, `UsersClient`, `ConfirmDialog`, `DataTableControls`, `LoadingSkeleton`)
- `src/lib/` — Auth role helpers, validation helpers, and Supabase client/server/proxy utilities
- `public/booknest-logo.png` — Application logo asset
- `BookNest_Presentation.pdf` — Project presentation deck
- `docs/` — Project documentation report (`Digital_Public_Library_and_Book_Exchange_System_Report.docx`, `Digital_Public_Library_and_Book_Exchange_System_Report_Preview.pdf`) and reference relational schema (`library_schema.sql`)

## Local Development
1. Copy `.env.example` to `.env.local` and configure your Supabase keys:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (optional server-only key)
2. Install dependencies and run the development server:
   ```bash
   npm install
   npm run dev
   ```

## Contributors
- **vishwajitup** ([@vishwajitup](https://github.com/vishwajitup)) — Repository Owner, Core Architecture, Auth & Frontend Portal
- **shradha1329** ([@shradha1329](https://github.com/shradha1329)) — Member 3 (REST APIs, Stock Synchronization, User Governance, Schema Docs & Vercel Config)
- **Sinchanausgr** ([@Sinchanausgr](https://github.com/Sinchanausgr)) — Opening Webpage Preloader & Frontend Experience
