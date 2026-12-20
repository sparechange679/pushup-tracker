-- Run this once in the InsForge dashboard SQL editor (fresh install, includes sit-ups).
-- Already ran an older schema.sql? Use migration-situps.sql instead.

create table if not exists public.challenge_state (
  user_id    uuid primary key default auth.uid(),
  email      text,
  day        int  not null default 0,
  strikes    int  not null default 0,
  last_date  date,
  notice     text default '',
  am_time    text not null default '07:00',
  pm_time    text not null default '18:00',
  updated_at timestamptz default now()
);

create table if not exists public.daily_progress (
  user_id   uuid not null default auth.uid(),
  day_date  date not null,
  am        int  not null default 0,
  pm        int  not null default 0,
  video     int  not null default 0,
  sit_am    int  not null default 0,
  sit_pm    int  not null default 0,
  sit_video int  not null default 0,
  credited  boolean not null default false,
  primary key (user_id, day_date)
);

create table if not exists public.videos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  title       text not null,
  storage_key text not null,
  url         text not null,
  reps        int  not null default 0,
  best        int  not null default 0,
  exercise    text not null default 'pushup',
  created_at  timestamptz default now()
);

alter table public.challenge_state enable row level security;
alter table public.daily_progress  enable row level security;
alter table public.videos          enable row level security;

create policy "own rows" on public.challenge_state for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.daily_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.videos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.challenge_state, public.daily_progress, public.videos to authenticated;
