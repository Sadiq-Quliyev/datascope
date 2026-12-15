-- DataScope AI — versiya 15: elanların bütün şəkilləri
-- Supabase → SQL Editor: upgrade-v14.sql-dən sonra bir dəfə işə salın (təkrar işə salmaq təhlükəsizdir).
--
-- Şəkillərin linkləri ayrıca cədvəldədir: axtarış nəticələri ağırlaşmır, şəkillər yalnız məhsul açılanda yüklənir.
-- Cədvəli sinxronizasiya doldurur (scripts/listing-photos.ts).

create table if not exists public.listing_photos (
  item_id    text primary key references public.listings(id) on delete cascade,
  urls       text[] not null default '{}',
  checked_at timestamptz not null default now()
);

alter table public.listing_photos enable row level security;

-- Yalnız təsdiqlənmiş elanların şəkilləri görünür; yazmaq yalnız server açarı ilə mümkündür
drop policy if exists "listing_photos: public read" on public.listing_photos;
create policy "listing_photos: public read" on public.listing_photos
  for select using (exists (select 1 from public.listings l where l.id = item_id and l.status = 'approved'));

revoke all on public.listing_photos from anon, authenticated;
grant select on public.listing_photos to anon, authenticated;
grant all on public.listing_photos to service_role;

notify pgrst, 'reload schema';

select count(*) as sekilli_elan from public.listing_photos;
