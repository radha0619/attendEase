-- attendEase Supabase Schema (PostgREST + RLS)
-- Run this in your Supabase SQL Editor

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Student',
  batch text not null default 'A',
  target_percentage integer not null default 75 check (target_percentage between 50 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = user_id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = user_id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Subjects & Labs
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  kind text not null default 'lecture' check (kind in ('lecture', 'lab', 'tutorial', 'activity')),
  faculty text not null default '',
  attended_classes integer not null default 0 check (attended_classes >= 0),
  total_classes integer not null default 0 check (total_classes >= 0),
  created_at timestamptz not null default now()
);

alter table public.subjects enable row level security;

create policy "Users can manage own subjects"
  on public.subjects for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Attendance Logs
create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  log_date date not null default current_date,
  status text not null check (status in ('present', 'absent', 'cancelled')),
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.attendance_logs enable row level security;

create policy "Users can manage own attendance logs"
  on public.attendance_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Exams
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  subject_code text not null default '',
  exam_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

alter table public.exams enable row level security;

create policy "Users can manage own exams"
  on public.exams for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
