-- Apricity — Supabase (PostgreSQL) Schema
-- Paste this entire file into: Supabase Dashboard -> SQL Editor -> Run
-- Safe to re-run (uses IF NOT EXISTS and idempotent triggers/policies).

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- Helper: auto-update updated_at column
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User profiles (optional — works with Supabase Auth or anonymous workspace key)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. Personalization (Nickname, Tone, Custom Instructions — synced via /api/personalization)
create table if not exists public.personalization (
  scope_key text primary key, -- 'default' for single-user server or auth user UUID
  owner_id uuid references auth.users (id) on delete cascade,
  nickname text not null default '',
  tone text not null default 'friendly'
    check (tone in ('friendly', 'concise', 'professional', 'direct', 'playful')),
  instructions text not null default '',
  preferred_mode text not null default 'office'
    check (preferred_mode in ('office', 'coding')),
  ui_locale text not null default 'en-US',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_personalization_updated_at on public.personalization;
create trigger trg_personalization_updated_at
  before update on public.personalization
  for each row execute function public.set_updated_at();

-- 3. Projects (Work / Code sandboxes and Quick Chats)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null,
  slug text,
  root_path text not null default '',
  mode text not null default 'office' check (mode in ('office', 'coding')),
  is_scratch boolean not null default false,
  pinned boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_owner on public.projects (owner_id, updated_at desc);

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- 4. Conversations (Threads inside Work or Code)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  title text not null default 'New chat',
  model text not null default 'sarvam-105b',
  reasoning_effort text not null default 'none'
    check (reasoning_effort in ('none', 'low', 'medium', 'high')),
  pinned boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_project on public.conversations (project_id, updated_at desc);
create index if not exists idx_conversations_owner on public.conversations (owner_id, updated_at desc);

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- 5. Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  role text not null check (role in ('system', 'user', 'assistant', 'tool')),
  content text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at asc);

-- 6. Content Studio Jobs (clipping, word-synced captions, dubbing metadata)
create table if not exists public.content_studio_jobs (
  id text primary key,
  owner_id uuid references auth.users (id) on delete cascade,
  title text not null,
  source_kind text not null default 'upload' check (source_kind in ('upload', 'youtube')),
  source_url text,
  start_label text not null default '00:00',
  end_label text not null default '00:30',
  template_id text not null default 'serif-glow',
  caption_language text not null default 'hi-IN',
  dub_enabled boolean not null default false,
  dub_language text,
  dub_method text, -- 'sarvam_dub_job' | 'instant_voice_clone' | 'bulbul_replace'
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  progress_pct real not null default 0,
  video_url text,
  srt_url text,
  error_message text,
  cues jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_studio_jobs_owner on public.content_studio_jobs (owner_id, created_at desc);

drop trigger if exists trg_studio_jobs_updated_at on public.content_studio_jobs;
create trigger trg_studio_jobs_updated_at
  before update on public.content_studio_jobs
  for each row execute function public.set_updated_at();

-- Row Level Security (RLS)
-- Server uses SUPABASE_SERVICE_ROLE_KEY (bypasses RLS safely on backend only).
-- Browser users with anon key can only access their own rows once Auth is enabled.
alter table public.profiles enable row level security;
alter table public.personalization enable row level security;
alter table public.projects enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.content_studio_jobs enable row level security;

drop policy if exists "profiles_self" on public.profiles;
create policy "profiles_self" on public.profiles
  for all using (auth.uid() = auth_user_id) with check (auth.uid() = auth_user_id);

drop policy if exists "personalization_self" on public.personalization;
create policy "personalization_self" on public.personalization
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "projects_self" on public.projects;
create policy "projects_self" on public.projects
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "conversations_self" on public.conversations;
create policy "conversations_self" on public.conversations
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "messages_self" on public.messages;
create policy "messages_self" on public.messages
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

drop policy if exists "studio_jobs_self" on public.content_studio_jobs;
create policy "studio_jobs_self" on public.content_studio_jobs
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- Explicit role grants (required on newer Supabase projects so backend service_role never hits 403/42501)
grant usage on schema public to service_role, authenticated, anon;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant all privileges on tables to service_role;
alter default privileges in schema public grant all privileges on sequences to service_role;
