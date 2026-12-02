-- DataScope AI: 6-cı yeniləmə, adminlər üçün iki addımlı doğrulama (2FA)
-- upgrade-v5.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- Bundan sonra admin hüquqları (elan əlavə etmək/silmək, istifadəçiləri bloklamaq və s.)
-- yalnız autentifikator tətbiqindəki 6 rəqəmli kodla təsdiqlənmiş sessiyada işləyir
-- (Supabase-də "aal2" səviyyəsi). Şifrə oğurlansa belə, kod olmadan admin paneli işləmir.
--
-- Telefonu itirmisinizsə, adminin 2FA-sını sıfırlamaq (növbəti girişdə QR kod yenidən göstərilir):
--   delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'admin@example.com');

-- İstifadəçi admin siyahısındadırmı (kodu hələ yazmasa da)? Sayt kod pəncərəsini açmaq üçün bunu soruşur.
create or replace function public.is_admin_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

grant execute on function public.is_admin_member() to anon, authenticated;

-- Admin hüququ: siyahıda olmaq + ikinci addım təsdiqlənib.
-- Bütün admin qaydaları və funksiyaları is_admin()-dən istifadə etdiyi üçün hamısına şamil olunur.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

grant execute on function public.is_admin() to anon, authenticated;
