-- DataScope AI: verilənlər bazası sxemi
-- Supabase → SQL Editor → New query → bu faylın məzmununu yapışdırın → Run

create table if not exists public.listings (
  id          text primary key,
  category    text not null check (category in ('cars', 'realestate', 'electronics', 'guitars', 'games', 'movies', 'clothing', 'jobs', 'universities', 'restaurants', 'travel')),
  title       text not null,
  subtitle    text not null default '',
  brand       text not null default '',
  price       numeric not null check (price >= 0),   -- AZN; kirayədə aylıq məbləğ
  price_unit  text,                                  -- məsələn '/ay'
  city        text not null default '',
  rating      numeric not null default 0,            -- 0–5; rəy yoxdursa 0
  reviews     integer not null default 0,
  reliability integer not null default 0,            -- 0–100; hesablanmayıbsa 0
  metric      numeric not null default 0,            -- yanacaq sərfi / sahə / performans / keyfiyyət
  specs       jsonb  not null default '[]'::jsonb,   -- [{"label": "...", "value": "..."}]
  tags        text[] not null default '{}',
  sentiment   jsonb  not null default '{"positive":0,"neutral":0,"negative":0}'::jsonb,
  pros        text[] not null default '{}',
  cons        text[] not null default '{}',
  hue         integer not null default 210,
  deal        text check (deal in ('rent', 'sale')),
  rooms       integer,
  source      text not null default 'manual',        -- məlumatın mənbəyi (API adı və s.)
  source_url  text,
  updated_at  timestamptz not null default now()
);

create index if not exists listings_category_idx on public.listings (category);

create table if not exists public.favorites (
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- Təhlükəsizlik qaydaları (Row Level Security)
alter table public.listings  enable row level security;
alter table public.favorites enable row level security;

-- Elanları hər kəs oxuya bilər; yazmaq yalnız server açarı (service role) ilə mümkündür.
drop policy if exists "listings are public" on public.listings;
create policy "listings are public" on public.listings
  for select using (true);

-- Hər istifadəçi yalnız öz seçilmişlərini görür və dəyişir.
drop policy if exists "own favorites: read" on public.favorites;
create policy "own favorites: read" on public.favorites
  for select using (auth.uid() = user_id);

drop policy if exists "own favorites: insert" on public.favorites;
create policy "own favorites: insert" on public.favorites
  for insert with check (auth.uid() = user_id);

drop policy if exists "own favorites: delete" on public.favorites;
create policy "own favorites: delete" on public.favorites
  for delete using (auth.uid() = user_id);
