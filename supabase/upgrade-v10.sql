-- DataScope AI: 10-cu yeniləmə, adminlər üçün iki addımlı doğrulamanın (2FA) ləğvi
-- Supabase → SQL Editor → New query → bu faylı yapışdırın → Run. Fayl təkrar işə salına bilər.
--
-- upgrade-v6.sql admin hüququnu autentifikator kodu ilə təsdiqlənmiş sessiyaya ("aal2") bağlamışdı.
-- Bundan sonra admin siyahısında olmaq və şifrə ilə daxil olmaq kifayətdir.
-- Admin qaydaları və funksiyaları is_admin()-dən istifadə etdiyi üçün dəyişiklik hamısına şamil olunur.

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

-- İstəyə görə: adminlərin autentifikator tətbiqindəki qeydiyyatını silmək (artıq istifadə olunmur).
-- Lazımdırsa, aşağıdakı sətrin əvvəlindəki "--" işarəsini silib işə salın:
-- delete from auth.mfa_factors where user_id in (select user_id from public.admins);
