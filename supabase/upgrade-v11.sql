-- DataScope AI: 11-ci yeniləmə, saytın sahibini adminlikdən çıxarmaq olmaz
-- Supabase → SQL Editor → New query → bu faylı yapışdırın → Run. Fayl təkrar işə salına bilər.
--
-- VACİB: işə salmazdan əvvəl aşağıdakı "SAHIBIN-EPOCTU@example.com" yerinə öz admin
-- hesabınızın e-poçtunu yazın (yalnız SQL Editor-da; bu faylda saxlamayın, GitHub-a düşməsin).
--
-- Nəticə:
--   - sahib həmişə admin qalır: heç bir admin onu adminlikdən çıxara bilməz;
--   - adminlər onsuz da bloklana bilmir (upgrade-v5.sql), bu qayda olduğu kimi qalır;
--   - sahib işarəsini yalnız SQL Editor-dan dəyişmək olar: "admins" cədvəlinə saytdan və API-dən
--     birbaşa yazmaq RLS ilə bağlıdır, dəyişiklik yalnız aşağıdakı funksiyadan keçir.

alter table public.admins add column if not exists is_owner boolean not null default false;

-- Sahibi işarələmək
do $$
declare
  owner_email text := 'SAHIBIN-EPOCTU@example.com';
  owner_id uuid;
begin
  select id into owner_id from auth.users where lower(email) = lower(owner_email);
  if owner_id is null then
    raise exception 'Bu e-poçtla istifadəçi tapılmadı: %. Faylın əvvəlində öz e-poçtunuzu yazın.', owner_email;
  end if;
  insert into public.admins (user_id, is_owner) values (owner_id, true)
  on conflict (user_id) do update set is_owner = true;
end;
$$;

-- Adminlik vermək/götürmək: sahibə toxunmaq olmaz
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
    if exists (select 1 from public.admins where user_id = target and is_owner) then
      raise exception 'Saytın sahibini adminlikdən çıxarmaq olmaz';
    end if;
    delete from public.admins where user_id = target;
  end if;
end;
$$;

grant execute on function public.admin_set_admin(uuid, boolean) to authenticated;

-- Sahibi dəyişmək və ya işarəni götürmək lazım olsa (yalnız SQL Editor-da):
--   update public.admins set is_owner = false where user_id = (select id from auth.users where email = '...');
