create schema if not exists private;

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
grant usage on schema private to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;

create policy "admin reads own row" on public.admins for select to authenticated
  using (user_id = (select auth.uid()));

-- Public catalogue. The full-resolution file path lives in photo_files, never here.
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  category text not null default 'General',
  location text not null default '',
  preview_path text not null,
  price_personal integer not null check (price_personal >= 1000),
  price_commercial integer not null check (price_commercial >= 1000),
  featured boolean not null default false,
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.photo_files (
  photo_id uuid primary key references public.photos(id) on delete cascade,
  original_path text not null
);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  amount integer not null,
  currency text not null default 'KES',
  status text not null default 'pending' check (status in ('pending','paid')),
  access_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table public.order_items (
  order_id uuid not null references public.orders(id) on delete cascade,
  photo_id uuid not null references public.photos(id) on delete restrict,
  licence text not null check (licence in ('personal','commercial')),
  price integer not null,
  primary key (order_id, photo_id)
);
create index order_items_photo_idx on public.order_items(photo_id);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 200),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
