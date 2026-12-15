-- DataScope AI: 14-cü yeniləmə, axtarış bazanın özündə
-- upgrade-v13.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər. Elanlar silinmir və dəyişmir, yalnız köməkçi sütunlar əlavə olunur.
--
-- Əvvəl sayt açılanda bütün elanlar telefona yüklənirdi. Bu fayldan sonra axtarış, sıralama və
-- saylar bazada hesablanır, sayt yalnız göstərdiyi elanları yükləyir.
--
-- Mətn qaydaları (qatlama, "gitara"/"noutbuk" işarələri, ballar) src/lib/searchEngine.ts və
-- src/lib/reliability.ts ilə eynidir: birini dəyişəndə o birini də dəyişin.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists fuzzystrmatch with schema extensions;
set search_path = public, extensions;

/* ------------------------------------------------------------------ */
/* 1. Köməkçi sütunlar və cədvəllər                                     */
/* ------------------------------------------------------------------ */

alter table public.listings add column if not exists search_text text not null default '';
alter table public.listings add column if not exists accessory boolean not null default false;
alter table public.listings add column if not exists rel integer not null default 0;          -- etibarlılıq balı: admin yazmayıbsa, hesablanan
alter table public.listings add column if not exists rel_notes text[] not null default '{}';
alter table public.listings add column if not exists score integer not null default 0;        -- uyğunluq balı (0–100)

-- Qiymət və göstərici aralığı: kateqoriya + kirayə/satış üzrə
create table if not exists public.search_ranges (
  category   text not null,
  deal       text not null,
  min_price  numeric not null,
  max_price  numeric not null,
  min_metric numeric not null,
  max_metric numeric not null,
  primary key (category, deal)
);

-- Eyni markanın orta qiyməti (etibarlılıq balı üçün)
create table if not exists public.search_medians (
  category text not null,
  deal     text not null,
  brand    text not null,
  price    numeric not null,
  primary key (category, deal, brand)
);

-- Elanlarda keçən sözlər: sorğunu başa düşmək və səhv yazılışı düzəltmək üçün
create table if not exists public.search_words (
  word    text collate "C" primary key,
  display text not null,
  n       integer not null,
  corpus  boolean not null,  -- elanın istənilən yerində keçən söz
  term    boolean not null,  -- axtarışda açar söz ola bilər
  brand   boolean not null   -- brend və ya teqdir
);
create index if not exists search_words_phrase_idx on public.search_words (word) where term and word like '% %';

-- Hazır saylar: 'meta' (kateqoriyalar, şəhərlər), 'trend' (qiymət indeksi)
create table if not exists public.search_stats (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.search_ranges  enable row level security;
alter table public.search_medians enable row level security;
alter table public.search_words   enable row level security;
alter table public.search_stats   enable row level security;
drop policy if exists "search_stats: public read" on public.search_stats;
create policy "search_stats: public read" on public.search_stats for select using (true);
grant select on public.search_stats to anon, authenticated;

/* ------------------------------------------------------------------ */
/* 2. Hər elan üçün hesablanan dəyərlər                                 */
/* ------------------------------------------------------------------ */

-- normalize(): kiçik hərf + Azərbaycan hərflərinin sadələşdirilməsi
create or replace function public.search_fold(t text)
returns text
language sql immutable parallel safe
set search_path = public
as $$
  select btrim(regexp_replace(
    translate(lower(translate(coalesce(t, ''), 'ƏIİÖÜŞÇĞЁÂ', 'əiiöüşçğёâ')), 'əıöüşçğёâ' || chr(775), 'eiouscgеa'),
    '\s+', ' ', 'g'));
$$;

-- Aksesuar və ehtiyat hissəsi bildirən sözlər (src/lib/searchEngine.ts: ACCESSORY_HINT)
create or replace function public.accessory_hint()
returns text
language sql immutable parallel safe
as $$
  select 'canta|backpack|cooler|soyuducu|altli[qg]|kabel|cexol|uzluk|adapter|klaviatura|keyboard|\ymouse\y|arxali[qg]|arxa sus|\yqab(i|lar|lari)?\y|\ycase\y|qoruyucu|ekran(i|lar|lari)\y|ehtiyat hisse|power ?bank|magsafe|zaryadka|stilus|\y(s|pro) pen\y|\yhub\y|watch band|\ystend\y|televizor ayaq';
$$;

create or replace function public.listing_derive(
  l public.listings,
  out search_text text, out accessory boolean, out rel integer, out rel_notes text[], out score integer
)
language plpgsql stable
set search_path = public
as $$
declare
  base    text := search_fold(concat_ws(' | ', l.title, l.brand, array_to_string(l.tags, ' | ')));
  name    text := search_fold(l.title);
  is_lap  boolean;
  rng     public.search_ranges;
  med     numeric;
  pts     integer := 50;
  notes   text[] := '{}';
  n_specs integer := case when jsonb_typeof(l.specs) = 'array' then jsonb_array_length(l.specs) else 0 end;
  padv    numeric;
  madv    numeric;
begin
  accessory := l.category = 'electronics' and l.price < 150
    and name ~ accessory_hint();

  search_text := base;
  if l.category = 'guitars' and base ~ 'gitar|guitar|fender|squier|ibanez|epiphone|gibson|strat|telecaster|les paul|pacifica|harley benton|jackson|\ycort\y' then
    search_text := search_text || ' | gitara';
  end if;
  if l.category = 'electronics' and not accessory then
    is_lap := base ~ 'noutbuk|laptop|notebook|macbook|thinkpad|thinkbook|ideapad|legion|\yloq\y|yoga|latitude|inspiron|vostro|\yxps\y|probook|elitebook|zbook|omnibook|pavilion|victus|\yomen\y|vivobook|zenbook|expertbook|\ytuf\y|\yrog\y|aspire|nitro|predator|swift|cyborg|katana|crosshair|msi modern|matebook';
    if is_lap then search_text := search_text || ' | noutbuk'; end if;
    if (is_lap or base ~ 'komputer|\ypc\y|monoblok')
       and base ~ 'gaming|gamer|\yrtx|\ygtx|\ytuf\y|\yrog\y|legion|\yloq\y|victus|\yomen\y|nitro|predator|cyborg|katana|crosshair|alienware' then
      search_text := search_text || ' | oyun';
    end if;
  end if;

  -- Etibarlılıq balı (src/lib/reliability.ts); admin özü yazıbsa, toxunulmur
  if l.reliability > 0 then
    rel := l.reliability;
  else
    if l.source_url ~* '^https?://' then pts := pts + 15; notes := notes || 'Tanınmış elan saytından gəlir'::text;
    elsif l.owner_id is not null then pts := pts + 10; notes := notes || 'Admin tərəfindən yoxlanılıb'::text;
    else notes := notes || 'Mənbə linki yoxdur'::text; end if;
    if l.image_url ~* '^https?://' then pts := pts + 10; notes := notes || 'Şəkli var'::text;
    else notes := notes || 'Şəkli yoxdur'::text; end if;
    if l.city <> '' then pts := pts + 5; notes := notes || 'Şəhər göstərilib'::text;
    else notes := notes || 'Şəhər göstərilməyib'::text; end if;
    if n_specs >= 3 then pts := pts + 10; notes := notes || 'Xüsusiyyətlər ətraflı yazılıb'::text;
    elsif n_specs > 0 then pts := pts + 5; notes := notes || 'Xüsusiyyətlər qismən yazılıb'::text;
    else notes := notes || 'Xüsusiyyətlər yazılmayıb'::text; end if;

    if l.brand <> '' then
      select m.price into med from public.search_medians m
      where m.category = l.category and m.deal = coalesce(l.deal, '') and m.brand = lower(l.brand);
    end if;
    if med is null or l.price <= 0 then pts := pts + 5; notes := notes || 'Qiyməti müqayisə etmək üçün kifayət qədər elan yoxdur'::text;
    elsif l.price < med * 0.2 then pts := pts - 15; notes := notes || 'Qiymət eyni markanın elanlarından çox aşağıdır: diqqətli olun'::text;
    elsif l.price > med * 6 then pts := pts - 5; notes := notes || 'Qiymət eyni markanın elanlarından çox yüksəkdir'::text;
    else pts := pts + 10; notes := notes || 'Qiymət eyni markanın elanlarına uyğundur'::text; end if;

    if l.reviews > 0 then
      if l.rating >= 4.2 then pts := pts + 5; notes := notes || 'İstifadəçi reytinqi yüksəkdir'::text;
      elsif l.rating < 3 then pts := pts - 10; notes := notes || 'İstifadəçi reytinqi aşağıdır'::text; end if;
    end if;
    rel := greatest(1, least(98, pts));
  end if;
  rel_notes := notes;

  -- Uyğunluq balı: matchScore()
  select * into rng from public.search_ranges r where r.category = l.category and r.deal = coalesce(l.deal, '');
  if rng.category is null then
    score := 0;
  else
    padv := case when rng.max_price = rng.min_price then 0.5 else 1 - least(1, greatest(0, (l.price - rng.min_price) / (rng.max_price - rng.min_price))) end;
    madv := case when rng.max_metric = rng.min_metric then 0.5 else least(1, greatest(0, (l.metric - rng.min_metric) / (rng.max_metric - rng.min_metric))) end;
    if l.category = 'cars' then madv := 1 - madv; end if; -- yanacaq sərfi: az olan yaxşıdır
    score := round(100 * (0.32 * rel / 100.0 + 0.26 * l.rating / 5.0 + 0.22 * madv + 0.2 * padv));
  end if;
end;
$$;

create or replace function public.listings_derive_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare d record;
begin
  select * into d from public.listing_derive(new);
  new.search_text := d.search_text;
  new.accessory   := d.accessory;
  new.rel         := d.rel;
  new.rel_notes   := d.rel_notes;
  new.score       := d.score;
  return new;
end;
$$;

-- Adı "z" ilə başlayır ki, digər yoxlamalardan sonra işləsin
drop trigger if exists zz_listings_derive on public.listings;
create trigger zz_listings_derive
  before insert or update on public.listings
  for each row execute function public.listings_derive_trigger();

/* ------------------------------------------------------------------ */
/* 3. Axtarış                                                          */
/* ------------------------------------------------------------------ */

-- Süzgəcləri şərtə çevirir. Bütün dəyərlər %L ilə dırnağa alınır.
create or replace function public.search_where(f jsonb)
returns text
language plpgsql immutable
set search_path = public
as $$
declare
  w text := 'status = ''approved''';
  t text;
  i integer := 0;
begin
  f := coalesce(f, '{}'::jsonb);
  if coalesce(f->>'category', '') <> '' then w := w || format(' and category = %L', f->>'category'); end if;
  if f->>'maxPrice' is not null then w := w || format(' and price <= %L::numeric', (f->>'maxPrice')::numeric); end if;
  if f->>'minPrice' is not null then w := w || format(' and price >= %L::numeric', (f->>'minPrice')::numeric); end if;
  if coalesce(f->>'city', '') <> '' then w := w || format(' and city = %L', f->>'city'); end if;
  if coalesce(f->>'deal', '') <> '' then w := w || format(' and deal = %L', f->>'deal'); end if;
  if coalesce((f->>'rooms')::numeric, 0) > 0 then w := w || format(' and rooms = %L::integer', (f->>'rooms')::numeric::integer); end if;
  if f->>'lowFuel' = 'true' then w := w || ' and category = ''cars'' and metric > 0 and metric <= 6.5'; end if;
  if f->>'positive' = 'true' then w := w || ' and rating >= 4.2'; end if;
  if coalesce((f->>'minRating')::numeric, 0) > 0 then w := w || format(' and rating >= %L::numeric', (f->>'minRating')::numeric); end if;
  if coalesce((f->>'minReliability')::numeric, 0) > 0 then w := w || format(' and rel >= %L::numeric', (f->>'minReliability')::numeric); end if;
  if jsonb_typeof(f->'terms') = 'array' then
    for t in select jsonb_array_elements_text(f->'terms') loop
      i := i + 1;
      exit when i > 12;
      t := left(t, 60);
      -- like: indeksdən istifadə üçün; ~: söz sözün əvvəlindən uyğun gəlsin ("iphone" "Epiphone"u tapmasın)
      w := w || format(' and search_text like %L and search_text ~ %L',
        '%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%',
        '(^|[^[:alnum:]])' || regexp_replace(t, '([^[:alnum:][:space:]])', '\\\1', 'g'));
    end loop;
  end if;
  -- Admin cədvəlindəki axtarış: ad, marka, şəhər və ya id
  if coalesce(f->>'text', '') <> '' then
    t := '%' || replace(replace(replace(left(search_fold(f->>'text'), 60), '\', '\\'), '%', '\%'), '_', '\_') || '%';
    w := w || format(' and (search_text like %L or search_fold(city) like %L or id ilike %L)', t, t, t);
  end if;
  return w;
end;
$$;

-- Nəticələrin bir səhifəsi. p_offset = 0 olanda ümumi saylar da qaytarılır.
create or replace function public.search_listings(p_filters jsonb, p_offset integer default 0, p_limit integer default 30, p_sort text default null)
returns jsonb
language plpgsql stable
security definer
set search_path = public, extensions
as $$
declare
  w     text := search_where(p_filters);
  ord   text;
  acc   text := 'accessory, ';
  items jsonb;
  stats jsonb := '{}'::jsonb;
begin
  -- Çanta axtarılmırsa, aksesuarlar məhsulların arxasında göstərilir
  if jsonb_typeof(p_filters->'terms') = 'array' and exists (
    select 1 from jsonb_array_elements_text(p_filters->'terms') x
    where x ~ accessory_hint()) then
    acc := '';
  end if;
  ord := case coalesce(p_sort, '')
    when 'title'       then 'title, id'
    when 'price-asc'   then 'price, id'
    when 'price-desc'  then 'price desc, id'
    when 'rating'      then 'rating desc, id'
    when 'reliability' then 'rel desc, rating desc, id'
    else case
      when p_filters->>'cheapFirst' = 'true' then acc || 'price, score desc, id'
      when p_filters->>'bestFirst' = 'true' then acc || 'case when rating >= 4.2 then 0 when rating > 0 then 2 else 1 end, score desc, rating desc, id'
      else acc || 'score desc, rating desc, id'
    end
  end;

  execute format(
    'select coalesce(jsonb_agg(to_jsonb(p) - ''search_text'' - ''rn'' order by rn), ''[]''::jsonb)
     from (select l.*, row_number() over () as rn from (select * from public.listings where %s order by %s offset %s limit %s) l) p',
    w, ord, greatest(0, coalesce(p_offset, 0)), least(1000, greatest(1, coalesce(p_limit, 30)))
  ) into items;

  if coalesce(p_offset, 0) <= 0 then
    execute format(
      'select jsonb_build_object(
         ''total'', count(*),
         ''category'', case when min(category) = max(category) then min(category) end,
         ''reviews'', coalesce(sum(reviews), 0),
         ''positive'', coalesce(sum(reviews * coalesce((sentiment->>''positive'')::numeric, 0)), 0),
         ''negative'', coalesce(sum(reviews * coalesce((sentiment->>''negative'')::numeric, 0)), 0),
         ''minPrice'', min(price), ''maxPrice'', max(price),
         ''medianPrice'', percentile_disc(0.5) within group (order by price))
       from public.listings where %s', w) into stats;
  end if;
  return stats || jsonb_build_object('items', items);
end;
$$;

-- Süzgəc panelindəki seçimlərin yanında neçə elan qalacağı
create or replace function public.search_facets(p_filters jsonb)
returns jsonb
language plpgsql stable
security definer
set search_path = public, extensions
as $$
declare r jsonb; c jsonb;
begin
  execute format('select jsonb_build_object(''3'', count(*) filter (where rating >= 3), ''4'', count(*) filter (where rating >= 4), ''4.5'', count(*) filter (where rating >= 4.5))
                  from public.listings where %s', search_where(p_filters - 'minRating')) into r;
  execute format('select jsonb_build_object(''60'', count(*) filter (where rel >= 60), ''70'', count(*) filter (where rel >= 70), ''80'', count(*) filter (where rel >= 80), ''90'', count(*) filter (where rel >= 90))
                  from public.listings where %s', search_where(p_filters - 'minReliability')) into c;
  return jsonb_build_object('rating', r, 'reliability', c);
end;
$$;

-- Bütün açar sözləri olan elanlar hansı kateqoriyalardadır
create or replace function public.search_categories(p_terms text[])
returns text[]
language plpgsql stable
security definer
set search_path = public, extensions
as $$
declare r text[];
begin
  if coalesce(cardinality(p_terms), 0) = 0 then return '{}'; end if;
  execute format('select coalesce(array_agg(distinct category), ''{}'') from public.listings where %s',
                 search_where(jsonb_build_object('terms', to_jsonb(p_terms)))) into r;
  return r;
end;
$$;

-- Sorğuya aid sözlər: açar sözlər, bazada keçən formalar və oxşar yazılışlar.
-- p_tokens: sorğudakı sözlər; p_forms: onların şəkilçisiz formaları (hamısı normallaşdırılmış)
create or replace function public.search_vocab(p_norm text, p_tokens text[], p_forms text[])
returns table (word text, display text, n integer, corpus boolean, term boolean, brand boolean)
language sql stable
security definer
set search_path = public, extensions
as $$
  with tok as (select distinct left(x, 40) collate "C" as t from unnest(p_tokens[1:40]) x where x <> ''),
  form as (select distinct left(x, 40) collate "C" as t from unnest((p_tokens[1:40] || p_forms[1:160])) x where x <> ''),
  pre as (select distinct left(t, k) collate "C" as t from form, generate_series(2, length(t)) k),
  hit as (
    select w.word from public.search_words w join pre on pre.t = w.word
    union
    select w.word from public.search_words w where w.term and w.word like '% %' and position(w.word in left(p_norm, 500)) > 0
    union
    select s.word from form cross join lateral (
      select w.word from public.search_words w
      where w.corpus and length(form.t) >= 3 and w.word >= form.t and w.word < (form.t || chr(1114111)) collate "C"
      order by w.word limit 3) s
    union
    select s.word from tok cross join lateral (
      select w.word from public.search_words w
      where w.corpus and length(tok.t) >= 4 and length(w.word) between greatest(4, length(tok.t) - 2) and length(tok.t) + 2
        and w.word >= left(tok.t, 1) and w.word < (left(tok.t, 1) || chr(1114111)) collate "C"
        -- yerdəyişmə ("mrecedes") burada 2 sayılır, ona görə hədd brauzerdəkindən 1 çoxdur
        and levenshtein_less_equal(w.word, tok.t, 3) <= case when length(tok.t) >= 9 then 3 else 2 end
      order by levenshtein_less_equal(w.word, tok.t, 3), w.n desc limit 25) s
  )
  select w.word::text, w.display, w.n, w.corpus, w.term, w.brand from public.search_words w join hit on hit.word = w.word;
$$;

/* ------------------------------------------------------------------ */
/* 4. Saylar, söz siyahısı və ballar (sinxronizasiyadan sonra çağırılır) */
/* ------------------------------------------------------------------ */

create or replace function public.build_search_meta()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.search_stats (key, value, updated_at)
  select 'meta', jsonb_build_object(
    'categories', coalesce((select jsonb_object_agg(c.category, to_jsonb(c) - 'category') from (
      select category, count(*) as count, min(price) as min, max(price) as max,
        percentile_disc(0.5) within group (order by price) as median,
        round(avg(price), 2) as avg,
        round(avg(price) filter (where deal = 'rent'), 2) as "avgRent",
        round(avg(rating) filter (where rating > 0), 2) as rating,
        round(avg(rel) filter (where rel > 0), 1) as reliability,
        count(*) filter (where city = '' or specs = '[]'::jsonb or tags = '{}') as incomplete,
        bool_or(search_text ~ '(^|[^[:alnum:]])telebe') as student
      from public.listings where status = 'approved' group by category) c), '{}'::jsonb),
    'cities', coalesce((select jsonb_agg(distinct city) from public.listings where status = 'approved' and city <> ''), '[]'::jsonb)
  ), now()
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
$$;

create or replace function public.build_price_trend()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.search_stats (key, value, updated_at)
  select 'trend', coalesce((
    with days as (select distinct recorded_on from public.price_history order by recorded_on desc limit 60),
    -- Hər elan üçün bazis: qeyd olunduğu ilk gündəki qiyməti
    base as (select distinct on (item_id) item_id, price from public.price_history order by item_id, recorded_on),
    r as (
      select h.recorded_on, l.category, round(avg(h.price / b.price) * 100, 1) as v
      from public.price_history h
      join days d on d.recorded_on = h.recorded_on
      join base b on b.item_id = h.item_id and b.price > 0
      join public.listings l on l.id = h.item_id and l.status = 'approved'
      group by 1, 2)
    select jsonb_agg(jsonb_build_object('date', x.recorded_on, 'values', x.v) order by x.recorded_on)
    from (select recorded_on, jsonb_object_agg(category, v) as v from r group by 1) x
  ), '[]'::jsonb), now()
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
$$;

-- p_full = false: yalnız saylar (tez). true: ballar, söz siyahısı və qiymət indeksi də yenilənir.
create or replace function public.refresh_search_index(p_full boolean default true)
returns integer
language plpgsql
security definer
set search_path = public
set statement_timeout = '300s'
as $$
declare total integer;
begin
  -- Yalnız server açarı, admin və SQL Editor çağıra bilər
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_admin() then
    raise exception 'permission denied';
  end if;

  if p_full then
    -- Eyni vaxtda iki yeniləmə bir-birini gözləməsin
    if not pg_try_advisory_xact_lock(hashtext('refresh_search_index')) then return -1; end if;

    delete from public.search_ranges where true;
    insert into public.search_ranges
      select category, coalesce(deal, ''), min(price), max(price), min(metric), max(metric)
      from public.listings where status = 'approved' group by 1, 2;

    delete from public.search_medians where true;
    insert into public.search_medians
      select category, coalesce(deal, ''), lower(brand), percentile_cont(0.5) within group (order by price)
      from public.listings where status = 'approved' and price > 0 and brand <> '' group by 1, 2, 3 having count(*) >= 5;

    update public.listings l set score = d.score
    from (select x.id, v.* from public.listings x cross join lateral public.listing_derive(x) v) d
    where l.id = d.id
      and (l.search_text, l.accessory, l.rel, l.rel_notes, l.score) is distinct from (d.search_text, d.accessory, d.rel, d.rel_notes, d.score);

    delete from public.search_words where true;
    insert into public.search_words (word, display, n, corpus, term, brand)
    with raw as (
      select w, count(*) as n
      from public.listings l
      cross join lateral regexp_split_to_table(
        concat_ws(' ', l.title, l.subtitle, l.brand, l.city, array_to_string(l.tags, ' '),
          (select string_agg(concat_ws(' ', s->>'label', s->>'value'), ' ')
           from jsonb_array_elements(case when jsonb_typeof(l.specs) = 'array' then l.specs else '[]'::jsonb end) s)),
        '[^[:alnum:]]+') w
      where l.status = 'approved' group by w),
    title as (
      select w, count(*) as n
      from public.listings l cross join lateral regexp_split_to_table(l.title, '[^[:alnum:]]+') w
      where l.status = 'approved' and l.category <> 'realestate' group by w),
    tag as (
      select w, count(*) as n
      from public.listings l cross join lateral unnest(array_append(l.tags, l.brand)) w
      where l.status = 'approved' group by w),
    every as (
      select search_fold(w) as word, w as display, n, true as corpus, false as term, false as brand from raw
      union all
      select search_fold(w), w, n, false, true, false from title
      union all
      select search_fold(w), w, n, false, true, true from tag),
    ok as (
      select * from every
      where word <> '' and length(word) <= 60 and case
        when corpus then length(word) >= 3 and word !~ '[0-9]'
        when brand then true
        else length(word) >= 3 and word ~ '^[[:alpha:]]'
          and word <> all (array['hybrid', 'standard', 'classic', 'player', 'modern', 'gaming', 'plus', 'vibe', 'legend', 'slim']) end)
    select word,
      (array_agg(display order by brand desc, term desc, n desc, display))[1],
      coalesce(sum(n) filter (where corpus), 0), bool_or(corpus), bool_or(term), bool_or(brand)
    from ok group by word;

    perform public.build_price_trend();
  end if;

  perform public.build_search_meta();
  select count(*) into total from public.listings where status = 'approved';
  return total;
end;
$$;

/* ------------------------------------------------------------------ */
/* 5. İcazələr                                                          */
/* ------------------------------------------------------------------ */

revoke execute on function public.listing_derive(public.listings), public.listings_derive_trigger(),
  public.build_search_meta(), public.build_price_trend(), public.refresh_search_index(boolean) from public, anon, authenticated;
grant execute on function public.refresh_search_index(boolean) to authenticated, service_role;
grant execute on function public.search_listings(jsonb, integer, integer, text), public.search_facets(jsonb),
  public.search_categories(text[]), public.search_vocab(text, text[], text[]) to anon, authenticated, service_role;

/* ------------------------------------------------------------------ */
/* 6. İlk hesablama və indekslər                                        */
/* ------------------------------------------------------------------ */

select public.refresh_search_index(true) as elan_sayi;

create index if not exists listings_search_text_idx on public.listings using gin (search_text gin_trgm_ops);
create index if not exists listings_rank_idx on public.listings (category, accessory, score desc, rating desc, id) where status = 'approved';
create index if not exists listings_rank_all_idx on public.listings (accessory, score desc, rating desc, id) where status = 'approved';
create index if not exists listings_cheap_idx on public.listings (category, accessory, price, score desc, id) where status = 'approved';
analyze public.listings;
analyze public.search_words;

-- API-yə yeni funksiyaları dərhal tanıtmaq üçün
notify pgrst, 'reload schema';
