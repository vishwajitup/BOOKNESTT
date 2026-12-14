-- ============================================================================
-- BookNest — Digital Public Library & Book Exchange System
-- PostgreSQL / Supabase Database Schema, Constraints, Indexes, Triggers & RLS
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Shared Trigger Helpers
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Users & Governance Profiles
--    Role levels:
--      1 = Admin
--      2 = Coordinator
--      3 = Librarian
--      4 = Volunteer
--      5 = Member
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role_level smallint not null default 5 check (role_level between 1 and 5),
  role_name text not null default 'Member',
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_users_role_level on public.users (role_level);
create index if not exists idx_users_is_active on public.users (is_active);

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- Automatically provision a Member profile row when a new auth user signs up
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role_level smallint;
  v_role_name text;
begin
  v_role_level := coalesce((new.raw_user_meta_data ->> 'role_level')::smallint, 5);
  if v_role_level < 1 or v_role_level > 5 then
    v_role_level := 5;
  end if;

  v_role_name := case v_role_level
    when 1 then 'Admin'
    when 2 then 'Coordinator'
    when 3 then 'Librarian'
    when 4 then 'Volunteer'
    else 'Member'
  end;

  insert into public.users (id, email, full_name, role_level, role_name)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    v_role_level,
    v_role_name
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Helper function for RLS policies
create or replace function public.current_user_role_level()
returns smallint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role_level from public.users where id = auth.uid() and is_active = true),
    99
  )::smallint;
$$;

-- ----------------------------------------------------------------------------
-- 3. Donors
-- ----------------------------------------------------------------------------
create table if not exists public.donors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  donor_type text not null check (
    donor_type in (
      'Individual',
      'Organization',
      'Publisher',
      'Educational Institution',
      'Government Agency'
    )
  ),
  email text not null unique,
  phone text not null,
  address text,
  notes text,
  previous_donation date,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_donors_type on public.donors (donor_type);
create index if not exists idx_donors_previous_donation on public.donors (previous_donation desc);

drop trigger if exists trg_donors_updated_at on public.donors;
create trigger trg_donors_updated_at
  before update on public.donors
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Books Catalog (8 BOOK_CATEGORIES)
-- ----------------------------------------------------------------------------
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  isbn text,
  category text not null check (
    category in (
      'Fiction',
      'Non-Fiction',
      'Science & Technology',
      'History & Biography',
      'Literature & Arts',
      'Children & Young Adult',
      'Reference & Academic',
      'Philosophy & Self-Help'
    )
  ),
  publisher text,
  publication_year integer check (publication_year is null or (publication_year >= 1000 and publication_year <= 2100)),
  description text,
  donor_id uuid references public.donors(id) on delete set null,
  total_copies integer not null default 0 check (total_copies >= 0),
  available_copies integer not null default 0 check (available_copies >= 0 and available_copies <= total_copies),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_books_category on public.books (category);
create index if not exists idx_books_donor_id on public.books (donor_id);
create index if not exists idx_books_available_copies on public.books (available_copies);
create index if not exists idx_books_title_author on public.books (title, author);

drop trigger if exists trg_books_updated_at on public.books;
create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Donations Log
-- ----------------------------------------------------------------------------
create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.donors(id) on delete restrict,
  book_id uuid not null references public.books(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 500),
  donation_date date not null default current_date,
  condition_notes text,
  logged_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_donations_donor_id on public.donations (donor_id);
create index if not exists idx_donations_book_id on public.donations (book_id);
create index if not exists idx_donations_date on public.donations (donation_date desc);

drop trigger if exists trg_donations_updated_at on public.donations;
create trigger trg_donations_updated_at
  before update on public.donations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Borrow Circulation Records
--    Status codes:
--      0 = Pending
--      1 = Issued
--      2 = Returned
--      3 = Overdue
-- ----------------------------------------------------------------------------
create table if not exists public.borrow_records (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete restrict,
  user_id uuid not null references public.users(id) on delete restrict,
  status smallint not null default 0 check (status in (0, 1, 2, 3)),
  issue_date date not null default current_date,
  due_date date not null,
  return_date date,
  notes text,
  processed_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_borrow_due_after_issue check (due_date >= issue_date)
);

create index if not exists idx_borrow_book_id on public.borrow_records (book_id);
create index if not exists idx_borrow_user_id on public.borrow_records (user_id);
create index if not exists idx_borrow_status on public.borrow_records (status);
create index if not exists idx_borrow_due_date on public.borrow_records (due_date);

drop trigger if exists trg_borrow_records_updated_at on public.borrow_records;
create trigger trg_borrow_records_updated_at
  before update on public.borrow_records
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Book Exchanges
--    Status codes:
--      0 = Proposed
--      1 = Completed
--      2 = Cancelled
-- ----------------------------------------------------------------------------
create table if not exists public.book_exchanges (
  id uuid primary key default gen_random_uuid(),
  offered_book_id uuid not null references public.books(id) on delete restrict,
  requested_book_id uuid not null references public.books(id) on delete restrict,
  proposer_id uuid not null references public.users(id) on delete restrict,
  approved_by uuid references public.users(id) on delete set null,
  status smallint not null default 0 check (status in (0, 1, 2)),
  notes text,
  proposed_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_exchange_distinct_books check (offered_book_id <> requested_book_id)
);

create index if not exists idx_exchanges_status on public.book_exchanges (status);
create index if not exists idx_exchanges_proposer_id on public.book_exchanges (proposer_id);
create index if not exists idx_exchanges_offered_book on public.book_exchanges (offered_book_id);
create index if not exists idx_exchanges_requested_book on public.book_exchanges (requested_book_id);

drop trigger if exists trg_book_exchanges_updated_at on public.book_exchanges;
create trigger trg_book_exchanges_updated_at
  before update on public.book_exchanges
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. Optional Atomic Stock Synchronization RPC Helpers
-- ----------------------------------------------------------------------------
create or replace function public.borrow_decrement_copy(p_book_id uuid)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books;
begin
  update public.books
  set available_copies = available_copies - 1
  where id = p_book_id
    and available_copies > 0
  returning * into v_book;

  return v_book;
end;
$$;

create or replace function public.borrow_restore_copy(p_book_id uuid)
returns public.books
language plpgsql
security definer
set search_path = public
as $$
declare
  v_book public.books;
begin
  update public.books
  set available_copies = least(available_copies + 1, total_copies)
  where id = p_book_id
  returning * into v_book;

  return v_book;
end;
$$;

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.donors enable row level security;
alter table public.books enable row level security;
alter table public.donations enable row level security;
alter table public.borrow_records enable row level security;
alter table public.book_exchanges enable row level security;

-- Users table policies
drop policy if exists "Users read own profile or admin reads all" on public.users;
create policy "Users read own profile or admin reads all"
  on public.users for select
  using (id = auth.uid() or public.current_user_role_level() <= 2);

drop policy if exists "Admins manage users" on public.users;
create policy "Admins manage users"
  on public.users for all
  using (public.current_user_role_level() = 1)
  with check (public.current_user_role_level() = 1);

-- Donors policies
drop policy if exists "Authenticated users view donors" on public.donors;
create policy "Authenticated users view donors"
  on public.donors for select
  using (auth.uid() is not null);

drop policy if exists "Coordinators and admins manage donors" on public.donors;
create policy "Coordinators and admins manage donors"
  on public.donors for all
  using (public.current_user_role_level() <= 2)
  with check (public.current_user_role_level() <= 2);

-- Books policies
drop policy if exists "Authenticated users view books" on public.books;
create policy "Authenticated users view books"
  on public.books for select
  using (auth.uid() is not null);

drop policy if exists "Coordinators and admins manage books" on public.books;
create policy "Coordinators and admins manage books"
  on public.books for all
  using (public.current_user_role_level() <= 2)
  with check (public.current_user_role_level() <= 2);

-- Donations policies
drop policy if exists "Authenticated users view donations" on public.donations;
create policy "Authenticated users view donations"
  on public.donations for select
  using (auth.uid() is not null);

drop policy if exists "Authenticated users log donations" on public.donations;
create policy "Authenticated users log donations"
  on public.donations for insert
  with check (auth.uid() is not null);

drop policy if exists "Coordinators and admins update or delete donations" on public.donations;
create policy "Coordinators and admins update or delete donations"
  on public.donations for update
  using (public.current_user_role_level() <= 2)
  with check (public.current_user_role_level() <= 2);

drop policy if exists "Coordinators and admins delete donations" on public.donations;
create policy "Coordinators and admins delete donations"
  on public.donations for delete
  using (public.current_user_role_level() <= 2);

-- Borrow records policies
drop policy if exists "Members view own borrow records and staff view all" on public.borrow_records;
create policy "Members view own borrow records and staff view all"
  on public.borrow_records for select
  using (user_id = auth.uid() or public.current_user_role_level() <= 2);

drop policy if exists "Members submit own pending borrow requests" on public.borrow_records;
create policy "Members submit own pending borrow requests"
  on public.borrow_records for insert
  with check (
    (user_id = auth.uid() and status = 0)
    or public.current_user_role_level() <= 2
  );

drop policy if exists "Coordinators and admins manage borrow records" on public.borrow_records;
create policy "Coordinators and admins manage borrow records"
  on public.borrow_records for update
  using (public.current_user_role_level() <= 2)
  with check (public.current_user_role_level() <= 2);

drop policy if exists "Coordinators and admins delete borrow records" on public.borrow_records;
create policy "Coordinators and admins delete borrow records"
  on public.borrow_records for delete
  using (public.current_user_role_level() <= 2);

-- Book exchanges policies
drop policy if exists "Authenticated users view exchanges" on public.book_exchanges;
create policy "Authenticated users view exchanges"
  on public.book_exchanges for select
  using (auth.uid() is not null);

drop policy if exists "Authenticated users propose exchanges" on public.book_exchanges;
create policy "Authenticated users propose exchanges"
  on public.book_exchanges for insert
  with check (
    (proposer_id = auth.uid() and status = 0)
    or public.current_user_role_level() <= 2
  );

drop policy if exists "Proposers cancel or staff manage exchanges" on public.book_exchanges;
create policy "Proposers cancel or staff manage exchanges"
  on public.book_exchanges for update
  using (
    proposer_id = auth.uid()
    or public.current_user_role_level() <= 2
  );

drop policy if exists "Proposers or staff delete exchanges" on public.book_exchanges;
create policy "Proposers or staff delete exchanges"
  on public.book_exchanges for delete
  using (
    proposer_id = auth.uid()
    or public.current_user_role_level() <= 2
  );
