-- DataScope AI: 5-ci yeniləmə, istifadəçini bloklamaq
-- upgrade-v4.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- Bloklanan istifadəçi:
--   * hesabına daxil ola bilmir (Supabase Auth: auth.users.banned_until);
--   * açıq sessiyaları bağlanır (giriş tokeni ən çox 1 saat ərzində etibarsız olur);
--   * rəy yaza, seçilmiş və qiymət xəbərdarlığı əlavə edə bilmir.

/* ------------------------------------------------------------------ */
/* 1. Bloklananlar                                                     */
/* ------------------------------------------------------------------ */

create table if not exists public.blocked_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  reason     text not null default '' check (char_length(reason) <= 300),
  blocked_by uuid references auth.users (id) on delete set null,
  blocked_at timestamptz not null default now()
);

alter table public.blocked_users enable row level security;

-- İstifadəçi yalnız özünün bloklanıb-bloklanmadığını görə bilər; adminlər hamısını
drop policy if exists "blocked_users: read own or admin" on public.blocked_users;
create policy "blocked_users: read own or admin" on public.blocked_users
  for select using (user_id = auth.uid() or public.is_admin());

-- Cari istifadəçi bloklanıbmı? (RLS qaydalarında istifadə olunur)
create or replace function public.is_blocked()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.blocked_users where user_id = auth.uid());
$$;

grant execute on function public.is_blocked() to anon, authenticated;

/* ------------------------------------------------------------------ */
/* 2. Bloklanan istifadəçi yaza bilməz                                  */
/* ------------------------------------------------------------------ */

drop policy if exists "reviews: write own" on public.reviews;
create policy "reviews: write own" on public.reviews
  for insert with check (auth.uid() = user_id and not public.is_blocked());

drop policy if exists "own favorites: insert" on public.favorites;
create policy "own favorites: insert" on public.favorites
  for insert with check (auth.uid() = user_id and not public.is_blocked());

drop policy if exists "price_alerts: own" on public.price_alerts;
create policy "price_alerts: own" on public.price_alerts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id and not public.is_blocked());

/* ------------------------------------------------------------------ */
/* 3. Bloklamaq və blokdan çıxarmaq                                    */
/* ------------------------------------------------------------------ */

-- block = true: bloklayır (istəyə görə rəylərini silir); false: blokdan çıxarır.
-- Silinən rəylərin sayını qaytarır.
create or replace function public.admin_set_blocked(target uuid, block boolean, reason text default '', delete_reviews boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin istifadəçini bloklaya bilər';
  end if;
  if target = auth.uid() then
    raise exception 'Özünüzü bloklaya bilməzsiniz';
  end if;
  if not exists (select 1 from auth.users where id = target) then
    raise exception 'İstifadəçi tapılmadı';
  end if;

  if block then
    if exists (select 1 from public.admins where user_id = target) then
      raise exception 'Admini bloklamaq olmaz: əvvəlcə admin hüququnu alın';
    end if;
    insert into public.blocked_users (user_id, reason, blocked_by)
    values (target, left(coalesce(reason, ''), 300), auth.uid())
    on conflict (user_id) do update set reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = now();
    -- Girişi bağlayır və açıq sessiyaları silir
    update auth.users set banned_until = 'infinity' where id = target;
    delete from auth.sessions where user_id = target;
    if delete_reviews then
      delete from public.reviews where user_id = target;
      get diagnostics n = row_count;
    end if;
  else
    delete from public.blocked_users where user_id = target;
    update auth.users set banned_until = null where id = target;
  end if;
  return n;
end;
$$;

grant execute on function public.admin_set_blocked(uuid, boolean, text, boolean) to authenticated;

-- Bloklanmış istifadəçini admin etmək olmaz
create or replace function public.admin_set_admin(target uuid, make boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin bunu edə bilər';
  end if;
  if target = auth.uid() and not make then
    raise exception 'Özünüzü admindən çıxara bilməzsiniz';
  end if;
  if make then
    if exists (select 1 from public.blocked_users where user_id = target) then
      raise exception 'Bloklanmış istifadəçini admin etmək olmaz: əvvəlcə blokdan çıxarın';
    end if;
    insert into public.admins (user_id) values (target) on conflict do nothing;
  else
    delete from public.admins where user_id = target;
  end if;
end;
$$;

/* ------------------------------------------------------------------ */
/* 4. İstifadəçi siyahısı: blok məlumatı ilə                            */
/* ------------------------------------------------------------------ */

drop function if exists public.admin_list_users();
create or replace function public.admin_list_users()
returns table (
  id              uuid,
  email           text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  is_admin        boolean,
  is_self         boolean,
  reviews         bigint,
  favorites       bigint,
  alerts          bigint,
  is_blocked      boolean,
  blocked_reason  text,
  blocked_at      timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin istifadəçilərə baxa bilər';
  end if;
  return query
    select u.id,
           u.email::text,
           u.created_at,
           u.last_sign_in_at,
           exists (select 1 from public.admins a where a.user_id = u.id),
           u.id = auth.uid(),
           (select count(*) from public.reviews r where r.user_id = u.id),
           (select count(*) from public.favorites f where f.user_id = u.id),
           (select count(*) from public.price_alerts p where p.user_id = u.id),
           b.user_id is not null,
           coalesce(b.reason, ''),
           b.blocked_at
    from auth.users u
    left join public.blocked_users b on b.user_id = u.id
    order by u.created_at desc
    limit 1000;
end;
$$;

grant execute on function public.admin_list_users() to authenticated;

