-- Only for databases created BEFORE sit-ups were added. Fresh installs use schema.sql and can skip this.
alter table public.daily_progress
  add column if not exists sit_am int not null default 0,
  add column if not exists sit_pm int not null default 0,
  add column if not exists sit_video int not null default 0;

alter table public.videos
  add column if not exists exercise text not null default 'pushup';
