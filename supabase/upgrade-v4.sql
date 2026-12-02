-- DataScope AI: 4-cü yeniləmə, genişləndirilmiş admin paneli
-- upgrade-v3.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər. Bütün funksiyalar əvvəlcə çağıranın admin olduğunu yoxlayır.

/* ------------------------------------------------------------------ */
/* 1. Ümumi statistika                                                 */
/* ------------------------------------------------------------------ */

create or replace function public.admin_stats()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin statistikaya baxa bilər';
  end if;
  return json_build_object(
    'users',          (select count(*) from auth.users),
    'users_week',     (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'admins',         (select count(*) from public.admins),
    'listings',       (select count(*) from public.listings),
    'listings_week',  (select count(*) from public.listings where created_at > now() - interval '7 days'),
    'reviews',        (select count(*) from public.reviews),
    'reviews_week',   (select count(*) from public.reviews where created_at > now() - interval '7 days'),
    'favorites',      (select count(*) from public.favorites),
    'alerts',         (select count(*) from public.price_alerts),
    'chat_messages',  (select count(*) from public.chat_messages),
    'snapshot_days',  (select count(distinct recorded_on) from public.price_history),
    'last_snapshot',  (select max(recorded_on) from public.price_history)
  );
end;
$$;

grant execute on function public.admin_stats() to authenticated;

/* ------------------------------------------------------------------ */
/* 2. İstifadəçilər                                                    */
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
  alerts          bigint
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
           (select count(*) from public.price_alerts p where p.user_id = u.id)
    from auth.users u
    order by u.created_at desc
    limit 1000;
end;
$$;

grant execute on function public.admin_list_users() to authenticated;

-- İstifadəçini admin edir və ya admin hüququnu geri alır. Özünüzü admindən çıxara bilməzsiniz.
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
    insert into public.admins (user_id) values (target) on conflict do nothing;
  else
    delete from public.admins where user_id = target;
  end if;
end;
$$;

grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;

/* ------------------------------------------------------------------ */
/* 3. Toplu qiymət dəyişikliyi                                         */
/* ------------------------------------------------------------------ */

-- Seçilmiş elanların qiymətini faizlə dəyişir (məs. -10 = 10% ucuzlaşdır). Dəyişən sətirlərin sayını qaytarır.
create or replace function public.admin_adjust_prices(ids text[], percent numeric)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin qiymətləri dəyişə bilər';
  end if;
  if percent is null or percent <= -100 or percent > 1000 then
    raise exception 'Faiz -100 ilə 1000 arasında olmalıdır';
  end if;
  update public.listings
     set price = round(price * (1 + percent / 100)),
         updated_at = now()
   where id = any (ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

grant execute on function public.admin_adjust_prices(text[], numeric) to authenticated;
