-- DataScope AI: 9-cu yeniləmə, istifadəçilərin öz elanlarını yerləşdirməsi
-- upgrade-v8.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- 1. Daxil olmuş istifadəçi elan yerləşdirə bilər. Elan əvvəlcə "pending" (yoxlamada) olur.
-- 2. Admin elanı təsdiqləyəndə ("approved") saytda hamıya görünür; rədd etsə ("rejected") görünmür.
-- 3. Hər istifadəçi öz elanlarını (statusu ilə) görür və silə bilər.
-- 4. Bloklanmış istifadəçi elan yerləşdirə bilməz; bir istifadəçinin ən çox 10 gözləyən elanı ola bilər.

/* ------------------------------------------------------------------ */
/* 1. Yeni sütunlar                                                    */
/* ------------------------------------------------------------------ */

alter table public.listings add column if not exists owner_id uuid references auth.users (id) on delete cascade;
alter table public.listings add column if not exists status text not null default 'approved';
alter table public.listings add column if not exists contact text;

alter table public.listings drop constraint if exists listings_status_check;
alter table public.listings add constraint listings_status_check check (status in ('pending', 'approved', 'rejected'));

alter table public.listings drop constraint if exists listings_contact_check;
alter table public.listings add constraint listings_contact_check check (contact is null or char_length(contact) <= 80);

create index if not exists listings_owner_idx on public.listings (owner_id);
create index if not exists listings_status_idx on public.listings (status);

/* ------------------------------------------------------------------ */
/* 2. Kim nəyi görür                                                    */
/* ------------------------------------------------------------------ */

-- Təsdiqlənmiş elanları hər kəs görür; gözləyən/rədd edilmiş elanı yalnız sahibi və admin görür.
drop policy if exists "listings are public" on public.listings;
create policy "listings are public" on public.listings
  for select using (status = 'approved' or owner_id = auth.uid() or public.is_admin());

/* ------------------------------------------------------------------ */
/* 3. İstifadəçi elan yerləşdirir və öz elanını silir                   */
/* ------------------------------------------------------------------ */

drop policy if exists "listings: user submit" on public.listings;
create policy "listings: user submit" on public.listings
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and status = 'pending'
    and source = 'user'
    and not public.is_blocked()
  );

drop policy if exists "listings: owner delete" on public.listings;
create policy "listings: owner delete" on public.listings
  for delete to authenticated using (owner_id = auth.uid());

-- Spamın qarşısı: bir istifadəçinin eyni anda ən çox 10 gözləyən elanı
create or replace function public.limit_pending_listings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is not null and new.status = 'pending'
     and (select count(*) from public.listings where owner_id = new.owner_id and status = 'pending') >= 10 then
    raise exception 'Yoxlamada gözləyən elanlarınız çoxdur (ən çox 10). Admin baxandan sonra yenisini əlavə edin.';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_limit_pending on public.listings;
create trigger listings_limit_pending
  before insert on public.listings
  for each row execute function public.limit_pending_listings();

/* ------------------------------------------------------------------ */
/* 4. Admin elanı təsdiqləyir / rədd edir                               */
/* ------------------------------------------------------------------ */

create or replace function public.admin_set_listing_status(target text, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Bunun üçün admin olmalısınız';
  end if;
  if new_status not in ('pending', 'approved', 'rejected') then
    raise exception 'Yanlış status: %', new_status;
  end if;
  update public.listings set status = new_status, updated_at = now() where id = target;
end;
$$;

grant execute on function public.admin_set_listing_status(text, text) to authenticated;

/* ------------------------------------------------------------------ */
/* 5. İstifadəçi şəkilləri: hər kəs yalnız öz qovluğuna yükləyir        */
/*    (listing-images/user/<istifadəçi id>/...)                        */
/* ------------------------------------------------------------------ */

drop policy if exists "listing-images: user insert own" on storage.objects;
create policy "listing-images: user insert own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = 'user'
    and (storage.foldername(name))[2] = auth.uid()::text
    and not public.is_blocked()
  );

drop policy if exists "listing-images: user delete own" on storage.objects;
create policy "listing-images: user delete own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = 'user'
    and (storage.foldername(name))[2] = auth.uid()::text
  );
