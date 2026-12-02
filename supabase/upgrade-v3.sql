-- DataScope AI: 3-cü yeniləmə — bütün 11 kateqoriyada elan saxlamaq
-- upgrade-v2.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → yapışdırın → Run
-- Təkrar işə salmaq təhlükəsizdir.

alter table public.listings drop constraint if exists listings_category_check;

alter table public.listings add constraint listings_category_check check (
  category in (
    'cars', 'realestate', 'electronics', 'guitars',
    'games', 'movies', 'clothing', 'jobs', 'universities', 'restaurants', 'travel'
  )
);
