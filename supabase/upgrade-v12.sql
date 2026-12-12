-- DataScope AI: 12-ci yeniləmə, AI söhbət limitləri, istifadə statistikası və cavablara rəy (👍/👎)
-- Supabase → SQL Editor → New query → bu faylı yapışdırın → Run. Fayl təkrar işə salına bilər.
--
-- Nəticə:
--   - hər istifadəçinin gündəlik AI sual limiti var: standart limit admin panelində dəyişdirilir,
--     istənilən istifadəçiyə ayrıca limit də qoymaq olar (0 = həmin istifadəçi üçün AI bağlıdır);
--   - hesabsız qonaqlar üçün ayrıca (daha kiçik) limit var, IP ünvanına görə sayılır
--     (IP özü saxlanılmır, yalnız onun şifrələnmiş izi);
--   - gün Bakı vaxtı ilə gecə saat 00:00-da yenilənir;
--   - AI-ni bütövlükdə söndürmək və modeli (Haiku / Sonnet / Opus) dəyişmək admin panelindən olur;
--   - hər sual "ai_usage" cədvəlinə yazılır: admin panelində ən çox verilən suallar,
--     uyğun elan tapılmayan suallar, 👍/👎 nəticələri və gündəlik qrafik buradan gəlir.
--
-- Bütün sayğac və limit yoxlamaları serverdə (ai-chat Edge Function, service_role) aparılır:
-- brauzerdən limiti keçmək və ya sayğacı sıfırlamaq olmur.

/* ------------------------------------------------------------------ */
/* Cədvəllər                                                           */
/* ------------------------------------------------------------------ */

-- Ümumi AI ayarları (tək sətir)
create table if not exists public.ai_settings (
  id            integer primary key default 1 check (id = 1),
  enabled       boolean not null default true,
  default_limit integer not null default 30 check (default_limit between 0 and 10000),
  guest_limit   integer not null default 5  check (guest_limit between 0 and 10000),
  model         text    not null default 'claude-haiku-5-5' check (model ~ '^claude-[a-z0-9.-]+$'),
  updated_at    timestamptz not null default now()
);
insert into public.ai_settings (id) values (1) on conflict (id) do nothing;

-- İstifadəçiyə xüsusi limit (sətir yoxdursa, standart limit işləyir)
create table if not exists public.ai_limits (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  daily_limit integer not null check (daily_limit between 0 and 10000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null
);

-- Hər AI sualı bir sətirdir
create table if not exists public.ai_usage (
  id            bigserial primary key,
  user_id       uuid references auth.users (id) on delete set null,
  guest_key     text,                                  -- qonağın IP izi (SHA-256), IP-nin özü deyil
  created_at    timestamptz not null default now(),
  question      text not null default '',
  model         text not null default '',
  status        text not null default 'started' check (status in ('started', 'ok', 'error', 'aborted')),
  error         text,
  picks         integer not null default 0,            -- tövsiyə olunan elan sayı (0 = uyğun elan tapılmayıb)
  searched      boolean not null default false,        -- AI bazada özü axtarış edibmi
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  feedback      smallint check (feedback in (-1, 1))
);

create index if not exists ai_usage_user_idx    on public.ai_usage (user_id, created_at desc);
create index if not exists ai_usage_guest_idx   on public.ai_usage (guest_key, created_at desc);
create index if not exists ai_usage_created_idx on public.ai_usage (created_at desc);

alter table public.ai_settings enable row level security;
alter table public.ai_limits   enable row level security;
alter table public.ai_usage    enable row level security;

-- Birbaşa oxumaq yalnız adminə açıqdır; yazmaq yalnız aşağıdakı funksiyalardan keçir
drop policy if exists "ai_settings: admin read" on public.ai_settings;
create policy "ai_settings: admin read" on public.ai_settings for select using (public.is_admin());
drop policy if exists "ai_limits: admin read" on public.ai_limits;
create policy "ai_limits: admin read" on public.ai_limits for select using (public.is_admin());
drop policy if exists "ai_usage: admin read" on public.ai_usage;
create policy "ai_usage: admin read" on public.ai_usage for select using (public.is_admin());

/* ------------------------------------------------------------------ */
/* Köməkçi: Bakı vaxtı ilə bu günün başlanğıcı                        */
/* ------------------------------------------------------------------ */

create or replace function public.ai_day_start()
returns timestamptz
language sql
stable
as $$
  select (date_trunc('day', now() at time zone 'Asia/Baku')) at time zone 'Asia/Baku';
$$;

/* ------------------------------------------------------------------ */
/* Edge Function üçün (yalnız service_role)                            */
/* ------------------------------------------------------------------ */

-- Limiti yoxlayır və uyğundursa sualı sayır. Cavab: {ok, id, limit, used, model} və ya {ok:false, reason, ...}
create or replace function public.ai_consume(p_user uuid, p_guest text, p_question text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s        public.ai_settings;
  lim      integer;
  used     integer;
  new_id   bigint;
begin
  select * into s from public.ai_settings where id = 1;
  if s is null then
    insert into public.ai_settings (id) values (1) on conflict (id) do nothing;
    select * into s from public.ai_settings where id = 1;
  end if;

  if not s.enabled then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  if p_user is null and coalesce(p_guest, '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'no_identity');
  end if;

  -- Eyni istifadəçinin eyni anda göndərdiyi sorğular limiti keçə bilməsin
  perform pg_advisory_xact_lock(hashtext('ai:' || coalesce(p_user::text, p_guest)));

  if p_user is not null then
    if exists (select 1 from public.blocked_users where user_id = p_user) then
      return jsonb_build_object('ok', false, 'reason', 'blocked');
    end if;
    select coalesce((select daily_limit from public.ai_limits where user_id = p_user), s.default_limit) into lim;
    select count(*) into used from public.ai_usage
      where user_id = p_user and created_at >= public.ai_day_start();
  else
    lim := s.guest_limit;
    select count(*) into used from public.ai_usage
      where user_id is null and guest_key = p_guest and created_at >= public.ai_day_start();
  end if;

  if used >= lim then
    return jsonb_build_object(
      'ok', false,
      'reason', case when lim = 0 then 'off' when p_user is null then 'guest_limit' else 'limit' end,
      'limit', lim,
      'used', used
    );
  end if;

  insert into public.ai_usage (user_id, guest_key, question, model)
  values (p_user, case when p_user is null then p_guest end, left(coalesce(p_question, ''), 500), s.model)
  returning id into new_id;

  return jsonb_build_object('ok', true, 'id', new_id, 'limit', lim, 'used', used + 1, 'model', s.model);
end;
$$;

-- Cavab bitəndə nəticəni yazır
create or replace function public.ai_finish(
  p_id bigint, p_status text, p_model text, p_in integer, p_out integer, p_picks integer, p_searched boolean, p_error text default null
)
returns void
language sql
security definer
set search_path = public
as $$
  update public.ai_usage
     set status = case when p_status in ('ok', 'error', 'aborted') then p_status else 'error' end,
         model = coalesce(nullif(p_model, ''), model),
         input_tokens = greatest(coalesce(p_in, 0), 0),
         output_tokens = greatest(coalesce(p_out, 0), 0),
         picks = greatest(coalesce(p_picks, 0), 0),
         searched = coalesce(p_searched, false),
         error = left(p_error, 200)
   where id = p_id;
$$;

revoke all on function public.ai_consume(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ai_finish(bigint, text, text, integer, integer, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.ai_consume(uuid, text, text) to service_role;
grant execute on function public.ai_finish(bigint, text, text, integer, integer, integer, boolean, text) to service_role;

/* ------------------------------------------------------------------ */
/* Sayt üçün (istifadəçilər)                                           */
/* ------------------------------------------------------------------ */

-- Cavaba 👍 (1) və ya 👎 (-1); null göndərilsə, rəy geri götürülür
create or replace function public.ai_rate(p_id bigint, p_rating smallint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_rating is not null and p_rating not in (-1, 1) then
    raise exception 'Rəy yalnız 1 və ya -1 ola bilər';
  end if;
  update public.ai_usage
     set feedback = p_rating
   where id = p_id
     and status = 'ok'
     and created_at > now() - interval '7 days'
     and (user_id = auth.uid() or (user_id is null and auth.uid() is null));
end;
$$;

grant execute on function public.ai_rate(bigint, smallint) to anon, authenticated;

-- Daxil olmuş istifadəçinin bu günkü limiti
create or replace function public.ai_my_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s   public.ai_settings;
  lim integer;
  used integer;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into s from public.ai_settings where id = 1;
  select coalesce((select daily_limit from public.ai_limits where user_id = auth.uid()), s.default_limit) into lim;
  select count(*) into used from public.ai_usage where user_id = auth.uid() and created_at >= public.ai_day_start();
  return jsonb_build_object('enabled', coalesce(s.enabled, true), 'limit', lim, 'used', used);
end;
$$;

grant execute on function public.ai_my_quota() to authenticated;

/* ------------------------------------------------------------------ */
/* Admin paneli                                                        */
/* ------------------------------------------------------------------ */

create or replace function public.admin_ai_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.ai_settings;
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin bunu görə bilər';
  end if;
  select * into s from public.ai_settings where id = 1;
  return jsonb_build_object(
    'enabled', s.enabled, 'default_limit', s.default_limit, 'guest_limit', s.guest_limit,
    'model', s.model, 'updated_at', s.updated_at
  );
end;
$$;

create or replace function public.admin_set_ai_settings(p_enabled boolean, p_default integer, p_guest integer, p_model text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin bunu dəyişə bilər';
  end if;
  if p_default < 0 or p_default > 10000 or p_guest < 0 or p_guest > 10000 then
    raise exception 'Limit 0 ilə 10000 arasında olmalıdır';
  end if;
  if p_model !~ '^claude-[a-z0-9.-]+$' then
    raise exception 'Model adı düzgün deyil';
  end if;
  insert into public.ai_settings (id, enabled, default_limit, guest_limit, model, updated_at)
  values (1, p_enabled, p_default, p_guest, p_model, now())
  on conflict (id) do update
    set enabled = excluded.enabled, default_limit = excluded.default_limit,
        guest_limit = excluded.guest_limit, model = excluded.model, updated_at = now();
end;
$$;

-- İstifadəçiyə xüsusi limit; p_limit null olsa, xüsusi limit silinir və standart limit işləyir
create or replace function public.admin_set_ai_limit(target uuid, p_limit integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin limit dəyişə bilər';
  end if;
  if p_limit is null then
    delete from public.ai_limits where user_id = target;
    return;
  end if;
  if p_limit < 0 or p_limit > 10000 then
    raise exception 'Limit 0 ilə 10000 arasında olmalıdır';
  end if;
  insert into public.ai_limits (user_id, daily_limit, updated_at, updated_by)
  values (target, p_limit, now(), auth.uid())
  on conflict (user_id) do update
    set daily_limit = excluded.daily_limit, updated_at = now(), updated_by = auth.uid();
end;
$$;

-- AI statistikası: son N gün
create or replace function public.admin_ai_stats(p_days integer default 14)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 14), 90)));
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Yalnız admin statistikaya baxa bilər';
  end if;

  select jsonb_build_object(
    'today',        (select count(*) from public.ai_usage where created_at >= public.ai_day_start()),
    'today_guests', (select count(*) from public.ai_usage where created_at >= public.ai_day_start() and user_id is null),
    'period',       (select count(*) from public.ai_usage where created_at >= since),
    'errors',       (select count(*) from public.ai_usage where created_at >= since and status = 'error'),
    'no_result',    (select count(*) from public.ai_usage where created_at >= since and status = 'ok' and picks = 0),
    'liked',        (select count(*) from public.ai_usage where created_at >= since and feedback = 1),
    'disliked',     (select count(*) from public.ai_usage where created_at >= since and feedback = -1),
    'input_tokens', (select coalesce(sum(input_tokens), 0) from public.ai_usage where created_at >= since),
    'output_tokens',(select coalesce(sum(output_tokens), 0) from public.ai_usage where created_at >= since),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n, 'errors', d.e) order by d.day)
      from (
        select to_char(created_at at time zone 'Asia/Baku', 'YYYY-MM-DD') as day,
               count(*) as n,
               count(*) filter (where status = 'error') as e
        from public.ai_usage where created_at >= since
        group by 1
      ) d
    ), '[]'::jsonb),
    'top_questions', coalesce((
      select jsonb_agg(jsonb_build_object('q', q.q, 'n', q.n) order by q.n desc)
      from (
        select min(question) as q, count(*) as n
        from public.ai_usage where created_at >= since and question <> ''
        group by lower(btrim(question))
        order by count(*) desc limit 10
      ) q
    ), '[]'::jsonb),
    'unanswered', coalesce((
      select jsonb_agg(jsonb_build_object('q', q.q, 'n', q.n) order by q.n desc)
      from (
        select min(question) as q, count(*) as n
        from public.ai_usage where created_at >= since and status = 'ok' and picks = 0 and question <> ''
        group by lower(btrim(question))
        order by count(*) desc limit 10
      ) q
    ), '[]'::jsonb),
    'disliked_recent', coalesce((
      select jsonb_agg(jsonb_build_object('q', d.question, 'at', d.created_at) order by d.created_at desc)
      from (
        select question, created_at from public.ai_usage
        where feedback = -1 order by created_at desc limit 10
      ) d
    ), '[]'::jsonb),
    'top_users', coalesce((
      select jsonb_agg(jsonb_build_object('email', t.email, 'n', t.n) order by t.n desc)
      from (
        select u.email::text as email, count(*) as n
        from public.ai_usage a join auth.users u on u.id = a.user_id
        where a.created_at >= since
        group by u.email order by count(*) desc limit 5
      ) t
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

grant execute on function public.admin_ai_settings() to authenticated;
grant execute on function public.admin_set_ai_settings(boolean, integer, integer, text) to authenticated;
grant execute on function public.admin_set_ai_limit(uuid, integer) to authenticated;
grant execute on function public.admin_ai_stats(integer) to authenticated;

-- İstifadəçilər siyahısı: AI limiti və bu günkü istifadə əlavə olunur.
-- Qaytarılan sütunlar dəyişdiyi üçün köhnə funksiya əvvəlcə silinir.
drop function if exists public.admin_list_users();

create function public.admin_list_users()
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
  blocked_at      timestamptz,
  ai_limit        integer,
  ai_used_today   bigint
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
           b.blocked_at,
           l.daily_limit,
           (select count(*) from public.ai_usage x where x.user_id = u.id and x.created_at >= public.ai_day_start())
    from auth.users u
    left join public.blocked_users b on b.user_id = u.id
    left join public.ai_limits l on l.user_id = u.id
    order by u.created_at desc
    limit 1000;
end;
$$;

grant execute on function public.admin_list_users() to authenticated;
