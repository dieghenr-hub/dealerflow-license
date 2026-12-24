create extension if not exists "pgcrypto";

create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  email text,
  products text[] not null default array['core'],
  mt5_login bigint,
  mt5_server text,
  activated_at timestamptz,
  expires_at timestamptz,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

alter table public.licenses enable row level security;