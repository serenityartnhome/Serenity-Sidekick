-- Serenity planning data: run once in Supabase → SQL Editor → New query → Run.
-- Only emails in public.team can read or write anything (row level security).
-- Before running: replace the four emails in the team insert at the bottom.
-- Safe to re-run: tables are created only if missing.

create extension if not exists pgcrypto;

create table if not exists public.team (
  email text primary key check (email = lower(email)),
  name text not null,
  research_cap numeric default 3,                   -- research hours per week (blank = none set)
  created_at timestamptz not null default now()
);

create table if not exists public.launches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  product text,
  launch_on date,
  status text not null default 'Planning' check (status in ('Planning', 'In progress', 'Launched')),
  notes text,
  example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Research & Strategy: every saved finding. Kind-specific fields live in data:
--   outlier    platform, account, followers, views, format, tag, hook, visual, concept, emotion, sentiment, apply, stars, hours
--   trend      trend_type, trend_source, first_seen, use_by, state, fits
--   question   q_source, times, sentiment, q_status
--   search     (notes only)
--   competitor platform, account, top_post, views
--   post       platform, format, posted_on, views, result, ab_pair, "48h" {hold, watch, saves, shares}, "7d" {...}
create table if not exists public.research (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('outlier', 'trend', 'question', 'search', 'competitor', 'post')),
  title text not null,
  link text,
  pillar text,
  owner text,
  notes text,
  archived boolean not null default false,
  data jsonb not null default '{}',
  example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Brainstorm board ideas for a month; each links to the research it came from
create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  pillar text check (pillar in ('Educational', 'Entertainment', 'Inspirational', 'Promotional')),
  format text,
  month text,                                        -- YYYY-MM
  source_id uuid references public.research (id) on delete set null,
  status text not null default 'Draft' check (status in ('Draft', 'Ready for check', 'In review', 'Approved', 'In production')),
  owner text,
  item_id uuid,
  notes text,
  example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Idea wall: any idea at all, with an optional reminder date
create table if not exists public.idea_wall (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text,
  status text not null default 'New' check (status in ('New', 'Exploring', 'Done', 'Archived')),
  owner text,
  notes text,
  link text,
  pinned boolean not null default false,
  remind_on date,
  remind_repeat text default 'Once' check (remind_repeat is null or remind_repeat in ('Once', 'Weekly', 'Fortnightly', 'Monthly')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Production: every post, ad, blog and email
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  channel text not null check (channel in ('Social', 'Ad', 'Blog', 'Email')),
  format text,
  platform text,
  status text not null default 'Idea' check (status in ('Idea', 'Drafting', 'Review', 'Approved', 'Scheduled', 'Live')),
  status_since timestamptz not null default now(),
  owner text,
  due date,
  publish_on date,
  launch_id uuid references public.launches (id) on delete set null,
  idea_id uuid references public.ideas (id) on delete set null,
  pillar text check (pillar in ('Educational', 'Entertainment', 'Inspirational', 'Promotional')),
  link text,
  notes text,
  review_note text,                                  -- set when sent back from review
  checklist jsonb not null default '[]',
  comments jsonb not null default '[]',              -- [{by, at, text}]
  history jsonb not null default '[]',               -- [{by, at, text}]
  example boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.key_dates (
  id uuid primary key default gen_random_uuid(),
  on_date date not null,
  name text not null,
  type text not null check (type in ('Asian festival', 'Western holiday', 'Sale', 'Launch')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.strategy (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  audience text,
  owner text,
  status text not null default 'Not started' check (status in ('Not started', 'Drafting', 'In review', 'Approved')),
  position int not null default 99,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Monthly plan: pieces per format per month
create table if not exists public.targets (
  id uuid primary key default gen_random_uuid(),
  month text not null,                               -- YYYY-MM
  format text not null,
  target int not null default 0,
  unique (month, format),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Team to-do list, shown on the Calendar screen
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  owner text,
  due date,
  status text not null default 'To do',
  area text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Email and SMS drafts written in the dashboard before they go to Klaviyo
create table if not exists public.drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'Email',
  title text not null,
  brief text,
  subject text,
  preview text,
  body text,
  audience text,
  owner text,
  status text not null default 'Draft',
  pushed_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The newest data pull, shared so every laptop shows the same sales and ads numbers.
-- key 'connector' is what the dashboard reads; key 'store' is the saved history, so the
-- next pull on any laptop only asks for the days since this one.
-- key 'request' is someone asking for fresh numbers from a page that can't pull (the hosted
-- copy): a computer running the dashboard locally takes it, pulls and shares the result.
create table if not exists public.pulls (
  key text primary key check (key in ('connector', 'store', 'request')),
  data jsonb not null,
  pulled_at timestamptz not null,
  pulled_by text,
  updated_at timestamptz not null default now()
);

-- A database made before 'request' existed: let the key in
alter table public.pulls drop constraint if exists pulls_key_check;
alter table public.pulls add constraint pulls_key_check check (key in ('connector', 'store', 'request'));

-- Customers: one card per customer problem (email, website form, chat, unsent order)
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  customer text,
  contact text,
  order_name text,
  kind text,
  source text,
  status text not null default 'New' check (status in ('New', 'Working on it', 'Waiting on customer', 'Done', 'Not a customer')),
  owner text,
  next_step text,
  notes text,
  link text,
  last_message text,
  last_from text,
  last_at timestamptz,
  history jsonb not null default '[]',               -- [{by, at, text}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at on every edit
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['launches', 'research', 'ideas', 'items', 'key_dates', 'strategy', 'targets', 'tasks', 'drafts', 'idea_wall', 'inquiries', 'pulls'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- Team check used by every policy. security definer so it can read team under RLS.
create or replace function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team where email = lower(auth.jwt() ->> 'email'))
$$;

do $$ declare t text; begin
  foreach t in array array['team', 'launches', 'research', 'ideas', 'items', 'key_dates', 'strategy', 'targets', 'tasks', 'drafts', 'idea_wall', 'inquiries', 'pulls'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists team_only on public.%I', t);
    execute format('create policy team_only on public.%I for all to authenticated using (public.is_team()) with check (public.is_team())', t);
  end loop;
end $$;

-- Live updates when a teammate edits something
do $$ declare t text; begin
  foreach t in array array['team', 'launches', 'research', 'ideas', 'items', 'key_dates', 'strategy', 'targets', 'tasks', 'drafts', 'idea_wall', 'inquiries', 'pulls'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------- seed data
-- REPLACE this with the real emails and names before running (never commit them). Each person also needs a user:
-- Authentication → Users → Add user → Send invitation (sign-ups stay off).
-- Add one line per person; the first is the owner (see "who can change the team" below).
insert into public.team (email, name) values
  ('owner@example.com', 'Owner')
on conflict (email) do nothing;

-- Tasks, ideas, key dates, strategy and targets are added by the app on the first sign-in,
-- into every table that is still empty: from site/data/team-plan.json (the team's saved
-- plan) when the repo has it, otherwise from the starter lists in site/js/plan/planSeed.js.

-- A team member can have no research hours set
alter table public.team alter column research_cap drop not null;

-- Workflow (from the mind map) on tasks and ideas
alter table public.tasks add column if not exists workflow text;
-- A task over several days: start_on is its first day, due its last
alter table public.tasks add column if not exists start_on date;
alter table public.idea_wall add column if not exists workflow text;

-- ---------------------------------------------------------------- who can change the team
-- Everyone on the team can see the team list, but only an owner can add, rename or remove
-- people. Without this, any member could add an outside email and give it full access.
alter table public.team add column if not exists role text not null default 'member';
alter table public.team drop constraint if exists team_role_check;
alter table public.team add constraint team_role_check check (role in ('owner', 'member'));
update public.team set role = 'owner' where email = 'owner@example.com';

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team where email = lower(auth.jwt() ->> 'email') and role = 'owner')
$$;

drop policy if exists team_only on public.team;
drop policy if exists team_read on public.team;
drop policy if exists owner_write on public.team;
create policy team_read on public.team for select to authenticated using (public.is_team());
create policy owner_write on public.team for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- The access checks are only for signed-in people; nobody signed out can call them
revoke execute on function public.is_team() from public, anon;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_team() to authenticated;
grant execute on function public.is_owner() to authenticated;
