-- DataScope AI: 2-ci versiya üçün baza yeniləməsi
-- schema.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər (artıq olan cədvəl və qaydalar yenidən yaradılır, məlumat silinmir).

/* ------------------------------------------------------------------ */
/* 1. Adminlər                                                         */
/* ------------------------------------------------------------------ */

create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Cari istifadəçi admindirmi? (RLS qaydalarında və saytda istifadə olunur)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- Hər kəs yalnız özünün admin olub-olmadığını görə bilər
drop policy if exists "admins: read own row" on public.admins;
create policy "admins: read own row" on public.admins
  for select using (user_id = auth.uid());

/* ------------------------------------------------------------------ */
/* 2. Elanlar: adminlər əlavə edir, dəyişir, silir                      */
/* ------------------------------------------------------------------ */

alter table public.listings add column if not exists created_at timestamptz not null default now();

drop policy if exists "listings: admin insert" on public.listings;
create policy "listings: admin insert" on public.listings
  for insert with check (public.is_admin());

drop policy if exists "listings: admin update" on public.listings;
create policy "listings: admin update" on public.listings
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "listings: admin delete" on public.listings;
create policy "listings: admin delete" on public.listings
  for delete using (public.is_admin());

/* ------------------------------------------------------------------ */
/* 3. İstifadəçi rəyləri                                               */
/* ------------------------------------------------------------------ */

create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  item_id     text not null references public.listings (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 60),
  city        text not null default '',
  rating      integer not null check (rating between 1 and 5),
  body        text not null check (char_length(body) between 10 and 1500),
  created_at  timestamptz not null default now(),
  unique (item_id, user_id)                    -- hər istifadəçi bir elana bir rəy
);

create index if not exists reviews_item_idx on public.reviews (item_id);
alter table public.reviews enable row level security;

drop policy if exists "reviews: public read" on public.reviews;
create policy "reviews: public read" on public.reviews
  for select using (true);

drop policy if exists "reviews: write own" on public.reviews;
create policy "reviews: write own" on public.reviews
  for insert with check (auth.uid() = user_id);

drop policy if exists "reviews: delete own or admin" on public.reviews;
create policy "reviews: delete own or admin" on public.reviews
  for delete using (auth.uid() = user_id or public.is_admin());

/* ------------------------------------------------------------------ */
/* 4. Qiymət tarixçəsi (Trendlər səhifəsi üçün)                        */
/* ------------------------------------------------------------------ */

create table if not exists public.price_history (
  item_id     text not null references public.listings (id) on delete cascade,
  recorded_on date not null default current_date,
  price       numeric not null,
  primary key (item_id, recorded_on)
);

alter table public.price_history enable row level security;

drop policy if exists "price_history: public read" on public.price_history;
create policy "price_history: public read" on public.price_history
  for select using (true);

-- Bütün elanların bugünkü qiymətini tarixçəyə yazır. Yalnız admin çağıra bilər.
create or replace function public.snapshot_prices()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin qiymətləri qeyd edə bilər';
  end if;
  insert into public.price_history (item_id, recorded_on, price)
  select id, current_date, price from public.listings
  on conflict (item_id, recorded_on) do update set price = excluded.price;
  get diagnostics n = row_count;
  return n;
end;
$$;

grant execute on function public.snapshot_prices() to authenticated;

-- İstəsəniz, hər gün avtomatik qeyd üçün (Database → Extensions → pg_cron aktiv olmalıdır):
--   select cron.schedule('daily-price-snapshot', '0 3 * * *',
--     $$ insert into public.price_history (item_id, recorded_on, price)
--        select id, current_date, price from public.listings
--        on conflict (item_id, recorded_on) do update set price = excluded.price $$);

/* ------------------------------------------------------------------ */
/* 5. Qiymət xəbərdarlıqları                                           */
/* ------------------------------------------------------------------ */

create table if not exists public.price_alerts (
  user_id      uuid not null references auth.users (id) on delete cascade,
  item_id      text not null references public.listings (id) on delete cascade,
  target_price numeric not null check (target_price > 0),
  created_at   timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.price_alerts enable row level security;

drop policy if exists "price_alerts: own" on public.price_alerts;
create policy "price_alerts: own" on public.price_alerts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

/* ------------------------------------------------------------------ */
/* 6. AI söhbət tarixçəsi                                              */
/* ------------------------------------------------------------------ */

create table if not exists public.chat_messages (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('user', 'assistant')),
  body       text not null,
  item_ids   text[] not null default '{}',
  engine     text,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_idx on public.chat_messages (user_id, created_at);
alter table public.chat_messages enable row level security;

drop policy if exists "chat_messages: own" on public.chat_messages;
create policy "chat_messages: own" on public.chat_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

/* ------------------------------------------------------------------ */
/* 7. Özünüzü admin etmək                                              */
/* ------------------------------------------------------------------ */
-- Əvvəlcə saytda həmin e-poçtla qeydiyyatdan keçin, sonra aşağıdakı sətrin əvvəlindəki
-- "--" işarəsini silib e-poçtu yazın və yalnız bu sətri işə salın:
--
-- insert into public.admins (user_id) select id from auth.users where email = 'sizin@email.az' on conflict do nothing;
