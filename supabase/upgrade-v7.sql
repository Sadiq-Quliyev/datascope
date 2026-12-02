-- DataScope AI: 7-ci yeniləmə, elan şəkilləri
-- upgrade-v6.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- 1. listings cədvəlinə şəkil linki sütunu əlavə olunur.
-- 2. Admin panelindən yüklənən şəkillər üçün Storage qovluğu ("listing-images") yaradılır:
--    hər kəs baxa bilər, yalnız admin (2FA ilə) yükləyə, dəyişə və silə bilər.

alter table public.listings add column if not exists image_url text;

alter table public.listings drop constraint if exists listings_image_url_check;
alter table public.listings add constraint listings_image_url_check
  check (image_url is null or (image_url ~* '^https?://' and char_length(image_url) <= 2000));

-- Şəkil qovluğu: açıq (linklə baxmaq olur), bir fayl ən çox 10 MB, yalnız şəkil növləri
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "listing-images: public read" on storage.objects;
create policy "listing-images: public read" on storage.objects
  for select using (bucket_id = 'listing-images');

drop policy if exists "listing-images: admin insert" on storage.objects;
create policy "listing-images: admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'listing-images' and public.is_admin());

drop policy if exists "listing-images: admin update" on storage.objects;
create policy "listing-images: admin update" on storage.objects
  for update to authenticated using (bucket_id = 'listing-images' and public.is_admin());

drop policy if exists "listing-images: admin delete" on storage.objects;
create policy "listing-images: admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'listing-images' and public.is_admin());
