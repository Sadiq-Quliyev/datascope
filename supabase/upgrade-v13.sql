-- DataScope AI: 13-cü yeniləmə, rədd edilmiş elanı düzəldib yenidən göndərmək
-- upgrade-v9.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- 1. İstifadəçi yalnız ÖZ və yalnız RƏDD EDİLMİŞ elanını dəyişə bilər.
-- 2. Dəyişdirilən elan mütləq yenidən "pending" (yoxlamada) olur: təsdiqlənmiş və ya
--    yoxlamada olan elanı istifadəçi dəyişə bilməz, rədd edilmişi birbaşa "approved" edə bilməz.
-- 3. Elanın id-si, sahibi və mənbəyi dəyişdirilə bilməz.
-- 4. Bloklanmış istifadəçi yenidən göndərə bilməz; 10 gözləyən elan limiti burada da işləyir.

/* ------------------------------------------------------------------ */
/* 1. Sahib rədd edilmiş elanını yenidən yoxlamaya göndərir             */
/* ------------------------------------------------------------------ */

drop policy if exists "listings: owner resubmit" on public.listings;
create policy "listings: owner resubmit" on public.listings
  for update to authenticated
  using (
    owner_id = auth.uid()
    and status = 'rejected'
    and not public.is_blocked()
  )
  with check (
    owner_id = auth.uid()
    and status = 'pending'
    and source = 'user'
    and not public.is_blocked()
  );

/* ------------------------------------------------------------------ */
/* 2. id və sahib dəyişdirilə bilməz (admin istisna)                    */
/* ------------------------------------------------------------------ */

create or replace function public.guard_listing_owner_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id then
    raise exception 'Elanın id-si və ya sahibi dəyişdirilə bilməz';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_guard_owner_update on public.listings;
create trigger listings_guard_owner_update
  before update on public.listings
  for each row execute function public.guard_listing_owner_update();

/* ------------------------------------------------------------------ */
/* 3. 10 gözləyən elan limiti yenidən göndərmədə də işləsin             */
/* ------------------------------------------------------------------ */

create or replace function public.limit_pending_listings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Yeniləmədə: elan onsuz da gözləyirdisə və ya dəyişikliyi admin edirsə, yoxlamırıq
  if tg_op = 'UPDATE' and (old.status = 'pending' or public.is_admin()) then
    return new;
  end if;
  if new.owner_id is not null and new.status = 'pending'
     and (select count(*) from public.listings where owner_id = new.owner_id and status = 'pending') >= 10 then
    raise exception 'Yoxlamada gözləyən elanlarınız çoxdur (ən çox 10). Admin baxandan sonra yenisini əlavə edin.';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_limit_pending on public.listings;
create trigger listings_limit_pending
  before insert or update of status on public.listings
  for each row execute function public.limit_pending_listings();
