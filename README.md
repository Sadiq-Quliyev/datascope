# DataScope AI

Təbii dildə axtarış, dərin araşdırma və çoxkateqoriyalı müqayisə platforması (demo SPA).
*Axtar • Analiz et • Daha yaxşı qərar ver*

Stack: **Vite + React 18 + TypeScript + Tailwind CSS 3 + Lucide React + Recharts**, baza və hesablar üçün **Supabase**

## VS Code-da işə salmaq

Tələb: [Node.js](https://nodejs.org) 18 və ya daha yeni versiya.

1. Qovluğu VS Code-da açın: `File → Open Folder…` → `datascope-ai`
2. Terminalı açın: `` Ctrl + ` ``
3. Asılılıqları quraşdırın və serveri başladın:

```bash
npm install
npm run dev
```

Brauzer avtomatik açılmasa, `http://localhost:5173` ünvanına keçin.

| Əmr | Təsvir |
| --- | --- |
| `npm run dev` | İnkişaf serveri (hot reload) |
| `npm run build` | `dist/` qovluğuna produksiya yığımı |
| `npm run preview` | Yığılmış versiyaya lokal baxış |
| `npm run typecheck` | TypeScript yoxlaması |

Tövsiyə olunan VS Code əlavəsi: *Tailwind CSS IntelliSense*.

## Layihə quruluşu

```
datascope-ai/
├─ index.html
├─ package.json, vite.config.ts, tsconfig.json
├─ tailwind.config.js, postcss.config.js
├─ public/favicon.svg, elan-sablonu.csv  # loqo və toplu yükləmə şablonu
├─ supabase/schema.sql, seed.sql  # baza sxemi və nümunə elanlar
├─ supabase/upgrade-v2.sql        # admin, rəylər, qiymət tarixçəsi, xəbərdarlıqlar, söhbət
├─ supabase/upgrade-v3.sql        # bütün kateqoriyalarda elan saxlamaq
├─ supabase/upgrade-v4.sql        # admin paneli: statistika, istifadəçilər, toplu qiymət dəyişikliyi
├─ supabase/upgrade-v5.sql        # istifadəçini bloklamaq
├─ supabase/upgrade-v6.sql        # adminlər üçün iki addımlı doğrulama (2FA; v10 ilə ləğv olunub)
├─ supabase/upgrade-v7.sql        # elan şəkilləri
├─ supabase/upgrade-v8.sql        # AI söhbət tarixçəsi (ayrı söhbətlər)
├─ supabase/upgrade-v10.sql       # admin 2FA-nın ləğvi (v6-nı geri qaytarır)
├─ supabase/upgrade-v11.sql       # saytın sahibini adminlikdən çıxarmaq olmaz
├─ supabase/upgrade-v12.sql       # AI söhbət: gündəlik limitlər, statistika, 👍/👎
├─ supabase/upgrade-v13.sql       # rədd edilmiş elanı düzəldib yenidən göndərmək
├─ supabase/upgrade-v14.sql       # axtarış bazada: çox elan üçün
├─ supabase/upgrade-v15.sql       # elanların bütün şəkilləri
├─ scripts/listing-photos.ts      # elan səhifələrindən şəkil linklərini yığır
├─ scripts/sync-listings.ts       # elanları mənbə saytlarla avtomatik sinxronlaşdırır
├─ .github/workflows/             # sinxronizasiyanı hər 6 saatdan bir işə salır
├─ supabase/functions/ai-chat/    # Claude API: limit, bazada axtarış (tool use), söz-söz cavab (streaming)
├─ scripts/import-listings.mjs    # rəsmi API-dən elan yükləmə
└─ src/
   ├─ main.tsx, App.tsx, index.css, types.ts
   ├─ data/mockData.ts          # 46 elan: avtomobil, əmlak, noutbuk, gitara + trend və rəylər
   ├─ lib/searchEngine.ts       # AZ/EN/RU sorğu təhlili, süzgəc, sıralama, söhbət cavabları
   ├─ lib/format.ts
   ├─ lib/supabase.ts, lib/api.ts  # canlı baza, hesablar, seçilmişlər
   ├─ lib/aiClient.ts             # AI Söhbət → ai-chat funksiyası
   ├─ components/               # Logo, Sidebar, Header, ItemCard, ItemArt, Cityscape, Widgets
   └─ views/                    # HomeView, SearchView, ChatView, InsightsView, FavoritesView, AdminView
```

## Nələri yoxlamaq olar

Axtarış sətrinə və ya AI Söhbətə yazın:

- `30 000 AZN-dən ucuz avtomobillər`
- `Bakıda 1000 AZN-ə qədər kirayə mənzil` (diakritikasız da işləyir: `bakida kiraye menzil`)
- `Az yanacaq sərf edən hibrid avtomobillər`
- `cheap laptop for students under 1200`
- `надёжный седан до 25 000`
- `guitars between 400 and 900`
- Söhbətdə davam sualları: `Bu modellər arasında hansı daha etibarlıdır?`, `Ən ucuzu hansıdır?`, `Bunları müqayisə et`

Sorğudan çıxarılan süzgəclər çip kimi görünür; çipi silmək nəticələri, müqayisə cədvəlini və qrafikləri dərhal yeniləyir.

## Əsl versiya: real baza, hesablar və yayımlama

`.env.local` doldurulmayana qədər sayt demo məlumatla işləyir. Aşağıdakı addımlardan sonra elanlar Supabase bazasından gəlir, istifadəçilər qeydiyyatdan keçir və seçilmişlər hesabda saxlanılır. Pulsuz planlar başlanğıc üçün kifayətdir.

### 1. Supabase layihəsi (baza + hesablar)

1. [supabase.com](https://supabase.com) saytında hesab açın və **New project** yaradın.
2. **SQL Editor → New query**: `supabase/schema.sql` faylının məzmununu yapışdırıb **Run** basın.
3. İstəyə görə `supabase/seed.sql` faylını da eyni qaydada işə salın. Bu, 46 nümunə (uydurma) elanı yükləyir ki, sayt dərhal dolu görünsün.
4. **Project Settings → API** bölməsindən `Project URL` və `anon public` açarını götürün.
5. Layihə qovluğunda `.env.example` faylının surətini `.env.local` adı ilə saxlayın və iki dəyəri yazın:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

6. `npm install`, sonra `npm run dev`. Sol aşağıda “Canlı baza” yazısı və yuxarıda **Daxil ol** düyməsi görünməlidir.

Qeydiyyatda Supabase standart olaraq e-poçta təsdiq linki göndərir (**Authentication → Sign In / Providers → Email** bölməsində dəyişmək olar).

### 2. Real elanların yüklənməsi (rəsmi API)

Yalnız icazəniz olan mənbədən istifadə edin. Elan saytlarından icazəsiz məlumat yığmaq onların qaydalarını poza bilər.

1. `.env.import.example` faylının surətini `.env.import` adı ilə saxlayın: Supabase `service_role` açarı, API ünvanı və API açarı.
2. `scripts/import-listings.mjs` faylında `mapListing` funksiyasını API-nizin sahə adlarına uyğunlaşdırın (lazım gələrsə `extractList` funksiyasını da).
3. İşə salın:

```bash
npm run import                # API-dən
npm run import -- data.json   # və ya JSON faylından sınaq
```

4. Nümunə elanları silmək üçün SQL Editor-da: `delete from public.listings where source = 'demo';`

`service_role` açarı gizlidir: onu `.env.local` faylına, brauzer koduna və ya GitHub-a yazmayın.

Mənbədə reytinq, rəy və etibarlılıq balı yoxdursa, onları 0 saxlayın. Sayt bu halda “Hələ rəy yoxdur” göstərir və uydurma rəqəm çıxarmır.

### 3. İnternetdə yayımlama (Vercel)

1. Layihəni GitHub-a yükləyin (`.env.local` və `.env.import` `.gitignore`-dadır, yüklənmir).
2. [vercel.com](https://vercel.com) → **Add New → Project** → GitHub repozitoriyasını seçin. Vite avtomatik tanınır.
3. **Environment Variables** bölməsinə `VITE_SUPABASE_URL` və `VITE_SUPABASE_ANON_KEY` əlavə edin → **Deploy**.
4. Supabase-də **Authentication → URL Configuration → Site URL** sahəsinə Vercel ünvanınızı yazın (təsdiq linkləri düzgün ünvana getsin).

### 4. Real AI cavabları (Claude API)

AI Söhbət sualı və daxili mühərrikin seçdiyi elanları `ai-chat` adlı Supabase Edge Function-a göndərir, o da Claude API-dən (Anthropic) cavab alır. Açar yalnız Supabase-də saxlanılır, brauzerə getmir.

- **Limitlər:** hər istifadəçinin gündəlik sual limiti var (standart 30), hesabsız qonaqlar üçün ayrıca limit (standart 5, IP-yə görə). Limitlər Bakı vaxtı ilə gecə 00:00-da yenilənir. Hamısı serverdə yoxlanılır.
- **Admin paneli → AI Söhbət:** AI-ni açıb-söndürmək, standart və qonaq limiti, model seçimi (Haiku / Sonnet / Opus), gündəlik qrafik, ən çox verilən suallar, uyğun elan tapılmayan suallar, 👍/👎 nəticələri.
- **Admin paneli → İstifadəçilər → AI limiti:** istənilən istifadəçiyə ayrıca limit (0 = AI bağlı) və ya “Standarta qaytar”.
- **Bazada axtarış (tool use):** daxili mühərrikin seçdiyi elanlar suala uyğun deyilsə, model `search_listings` aləti ilə bazada özü axtarır. Yalnız təsdiqlənmiş elanları görür və yalnız onları tövsiyə edə bilər.
- **Söz-söz cavab (streaming):** cavab yazıldıqca görünür, “Dayandır” düyməsi ilə kəsmək olar. Xəta olanda səbəb göstərilir və “Yenidən cəhd et” düyməsi çıxır.

Quraşdırma:

1. [platform.claude.com](https://platform.claude.com) saytında **API Keys → Create Key** ilə açar yaradın (`sk-ant-...`) və hesaba balans əlavə edin.
2. Supabase **SQL Editor**: `supabase/upgrade-v12.sql` faylını işə salın (limitlər və statistika cədvəlləri).
3. Supabase-də **Edge Functions → Secrets**:
   - `ANTHROPIC_API_KEY`: həmin açar;
   - `ALLOWED_ORIGINS` (tövsiyə olunur): saytın ünvanları vergüllə, məsələn `https://datascope.az,https://www.datascope.az,http://localhost:5173`. Başqa saytlar funksiyanı brauzerdən çağıra bilməyəcək.
   - Köhnə `CLAUDE_MODEL` secret-i artıq istifadə olunmur: model admin panelindən seçilir.
4. **Edge Functions → ai-chat → Code** (yoxdursa **Deploy a new function → Via Editor**, adı dəqiq `ai-chat`): `supabase/functions/ai-chat/index.ts` faylının məzmununu yapışdırıb **Deploy** basın. “Verify JWT” seçimi açıq qalsın.
5. Saytı yeniləyin və AI Söhbətdə sual verin. Cavab söz-söz yazılırsa və altında 👍/👎 görünürsə, işləyir.

Problem olarsa:

- Cavabın altında səbəb yazılır (limit doldu, server məşğuldur və s.). Ətraflı məlumat: Supabase **Edge Functions → ai-chat → Logs**.
- `quota_unavailable` — `upgrade-v12.sql` işə salınmayıb.
- `bad_key` / `401` — açar səhvdir və ya `ANTHROPIC_API_KEY` adı düz yazılmayıb.
- “credit balance” — Anthropic hesabında balans yoxdur.
- `origin_not_allowed` — saytın ünvanı `ALLOWED_ORIGINS` siyahısında yoxdur.

Bilməli olduqlarınız: Claude API ödənişlidir, hər sorğu tokenə görə hesabdan çıxılır. Limitlər xərci məhdudlaşdırır, amma Anthropic Console-da əlavə xərc limiti (spend limit) qoymaq yenə də tövsiyə olunur. Ən ucuz model Haiku 5.5-dir və söhbət üçün kifayətdir.

### Hələ real olmayan hissələr

- **Axtarış səhifəsi** (süzgəclər, sıralama, müqayisə) daxili qayda əsaslı mühərriklə işləyir; real AI yalnız AI Söhbətdə cavab mətnini yazır.
- **Analizlər** və **Tövsiyələr** səhifələrindəki rəy əhvalı (müsbət/neytral/mənfi faizləri) elanın mənbə məlumatından gəlir, saytda yazılan rəylərdən hesablanmır.
- **Pro plan** və ödəniş qoşulmayıb.

## Versiya 2: yeniliklər və yeniləmə addımları

**Nə əlavə olunub**

- **Admin paneli:** elanları saytdan əlavə etmək, dəyişmək, silmək; istifadəçi rəylərini silmək; “Bugünkü qiymətləri qeyd et” düyməsi. Yalnız admin siyahısındakı hesablar görür, baza qaydaları başqalarının dəyişiklik etməsinə icazə vermir.
- **Elan pəncərəsi:** kartın şəklinə və ya başlığına basanda bütün xüsusiyyətlər, üstünlüklər və çatışmazlıqlar, rəylər, qiymət xəbərdarlığı açılır.
- **Real rəylər:** hesaba daxil olan istifadəçi hər elana bir rəy yaza bilər. Reylər səhifəsi canlı bazada bu rəyləri göstərir.
- **Qiymət xəbərdarlığı:** elan üçün hədəf qiymət qurulur; qiymət ona düşəndə zəng işarəsində bildiriş görünür.
- **Seçilmişlər səhifəsi** və orada xəbərdarlıqların siyahısı.
- **Real Trendlər:** qiymət indeksi admin paneldə qeyd olunan günlük qiymətlərdən qurulur (ən azı iki fərqli gün lazımdır). Qeyd yoxdursa, qrafik “nümunə” kimi işarələnir.
- **Müqayisə:** “Linki kopyala” (link açılanda eyni müqayisə görünür) və “Çap et / PDF”.
- **AI Söhbət:** söhbət tarixçəsi saxlanılır (hesabda və ya brauzerdə), “Kopyala” və “Yeni söhbət” düymələri.
- **Mobil görünüş:** telefonda alt naviqasiya paneli, sadələşdirilmiş başlıq, cədvəllər ekrandan çıxmır.
- **Sabitlik:** ağ ekran əvəzinə xətanın mətni, AI xidməti yüklənəndə avtomatik təkrar cəhd (əvvəlki düzəlişlər).

**Yeniləmə addımları (bir dəfə)**

1. Supabase → **SQL Editor**: `supabase/upgrade-v2.sql` faylını işə salın. Təkrar işə salmaq təhlükəsizdir.
2. Saytda admin olacaq e-poçtla qeydiyyatdan keçin. Sonra SQL Editor-da (e-poçtu öz e-poçtunuzla dəyişin):

```sql
insert into public.admins (user_id) select id from auth.users where email = 'sizin@email.az' on conflict do nothing;
```

   Bir neçə admin lazımdırsa, bu sətri hər e-poçt üçün təkrarlayın. Saytı yeniləyəndən sonra menyuda **Admin paneli** görünəcək.
3. Supabase → **Edge Functions → ai-chat → Code**: `supabase/functions/ai-chat/index.ts` faylının məzmununu yapışdırıb **Deploy** basın (ehtiyat model düzəlişi).
4. `npm install`, sonra `npm run dev`.

İstəsəniz, Trendlər üçün qiymətlər hər gün avtomatik qeyd oluna bilər: `upgrade-v2.sql` faylının 4-cü bölməsindəki `cron.schedule` nümunəsinə baxın (pg_cron genişlənməsi aktiv olmalıdır).

## Cədvəldən toplu elan yükləmə

Çoxlu real elanı bir dəfəyə əlavə etmək üçün (admin hesabı lazımdır):

1. Saytda **Admin paneli → Cədvəldən yüklə** açın və `elan-sablonu.csv` şablonunu endirin (faylı layihədə `public/elan-sablonu.csv` kimi də tapa bilərsiniz).
2. Şablonu Excel və ya Google Sheets-də açın, hər sətrə bir elan yazın. Məcburi sütunlar: `kateqoriya` (Avtomobil, Əmlak, Elektronika, Musiqi alətləri), `başlıq`, `qiymət`; əmlak üçün `elan_növü` (kirayə və ya satılır). Başlığı “NÜMUNƏ” ilə başlayan sətirlər yüklənmir.
3. CSV kimi saxlayın: Excel-də **Fərqli saxla → CSV UTF-8** (adi “CSV” seçsəniz, Azərbaycan hərfləri pozulur), Google Sheets-də **Fayl → Endir → CSV**.
4. Faylı pəncərədə seçin. Hansı sətirlərin hazır olduğunu və hansılarda problem olduğunu (sətir nömrəsi ilə) görəcəksiniz, sonra **Bazaya yüklə** basın.

Eyni kateqoriya, başlıq və şəhərlə faylı yenidən yükləsəniz, elan təkrarlanmır, yenilənir. Reytinq, rəy sayı və etibarlılıq bilinmirsə, boş saxlayın: sayt bu halda uydurma rəqəm göstərmir.

## Bütün 10 kateqoriya və açıq mənbəli məlumat

Bütün kateqoriyalar (oyunlar, filmlər, geyim, iş, restoranlar, səyahət daxil) elan saxlaya bilir. Elanı olmayan kateqoriya menyuda “Boş” kimi görünür.

1. Supabase → **SQL Editor**: `supabase/upgrade-v3.sql` faylını işə salın (bazanın kateqoriya məhdudiyyətini 11 kateqoriyaya genişləndirir).
2. **Admin paneli → Cədvəldən yüklə** ilə `data/datascope-real-melumat.csv` faylını yükləyin: avtomobil, əmlak, iş (maaşlar) və səyahət üzrə açıq mənbələrdən toplanmış 21 qeyd. Hər qeydin mənbə linki var və elan pəncərəsində “Mənbə” kimi görünür.

Bu qeydlər fərdi satış elanları deyil, açıq bazar məlumatıdır (rəsmi statistika, aviaşirkətlərin saytları, səfirlik icmalı). Qiymətlər dəyişə bilər, təqdimatdan əvvəl mənbə linklərindən yoxlayın.

## Genişləndirilmiş admin paneli

Supabase → **SQL Editor**: `upgrade-v3.sql`-dən sonra `supabase/upgrade-v4.sql` faylını işə salın. Panel bölmələri:

- **Ümumi baxış:** istifadəçi, elan, rəy, seçilmiş, xəbərdarlıq sayları (son 7 gün daxil), kateqoriyalar üzrə qiymət aralığı, natamam elanlar, ən çox rəy yazılan elanlar.
- **Elanlar:** sıralama, bir neçə elanı seçib toplu silmək və ya qiymətini faizlə dəyişmək, elanın surətini çıxarmaq, CSV/JSON ixracı, ixrac olunmuş JSON faylını geri yükləmə (eyni id-li elan yenilənir).
- **Rəylər:** mətn və reytinqə görə süzgəc, bütün rəylər səhifə-səhifə, silməzdən əvvəl təsdiq.
- **İstifadəçilər:** e-poçt, qeydiyyat və son giriş tarixi, fəaliyyət sayları; SQL yazmadan admin etmək və ya admin hüququnu almaq.

### İstifadəçini bloklamaq

Supabase → **SQL Editor**: `upgrade-v4.sql`-dən sonra `supabase/upgrade-v5.sql` faylını işə salın. Sonra **Admin paneli → İstifadəçilər** bölməsində istifadəçinin yanındakı **Blokla** düyməsini basın, istəsəniz səbəb yazın və rəylərini də silin.

Bloklanan istifadəçi hesabına daxil ola bilmir, açıq sessiyası bağlanır (ən çox 1 saat ərzində), rəy yaza, seçilmiş və qiymət xəbərdarlığı əlavə edə bilmir. Adminləri və özünüzü bloklamaq olmur. **Blokdan çıxar** hər şeyi geri qaytarır (silinmiş rəylərdən başqa).

### Masaüstü proqram (.exe)

`desktop/` qovluğu saytı Electron ilə Windows proqramına çevirir. Sayt proqramın içindədir. Elanlar, giriş və AI söhbət canlı Supabase bazası ilə işləyir, ona görə internet lazımdır.

```bash
cd desktop
npm install
npm start        # proqramı yoxlamaq üçün açır
npm run dist     # desktop/release/DataScope-AI-Setup-<versiya>.exe
```

Build `.env.local` faylındakı Supabase açarlarını götürür. Saytın görünüşü dəyişəndə yeni `.exe` yığın: əvvəlcə `desktop/package.json`-da `version`-u artırın, quraşdırıcı köhnə versiyanın üstünə yazılır. Fayl imzalanmadığı üçün Windows ilk dəfə "Windows PC-ni qorudu" xəbərdarlığı göstərir: **Ətraflı → Hər halda işə sal** basın.

### Elanların avtomatik yenilənməsi

`.github/workflows/sync-listings.yml` GitHub Actions-da hər 6 saatdan bir `npm run sync` (`scripts/sync-listings.ts`) işə salır. Skript turbo.az, bina.az, tap.az, lalafo.az, iTicket və Wolt-dan elanları yenidən toplayır və bazanı yeniləyir:

- yeni elanlar əlavə olunur;
- qiymət, şəkil və məlumat dəyişikliyi yenilənir;
- mənbədə artıq olmayan elanlar silinir, onlarla birlikdə rəyləri və seçilmişlərdəki qeydləri də silinir;
- bugünkü qiymətlər qiymət tarixçəsinə yazılır.

Sayt cavab verməsə, onun elanlarına toxunulmur. Ümumilikdə 100-dən az elan toplanarsa, baza ümumiyyətlə dəyişdirilmir.

Qurmaq üçün GitHub-da **Settings → Secrets and variables → Actions → New repository secret** bölməsində iki sirr əlavə edin:

- `SUPABASE_URL`: Supabase → Project Settings → API → Project URL;
- `SUPABASE_SERVICE_ROLE_KEY`: eyni səhifədəki **service_role** açarı. Bu açar gizlidir, onu heç yerə yazmayın, yalnız buraya.

Sonra **Actions → Elanları sinxronlaşdır → Run workflow** ilə dərhal yoxlaya bilərsiniz. Tezliyi faylındakı `cron` sətrində dəyişmək olar. Admin panelində toplanmış elana etdiyiniz əl dəyişiklikləri növbəti sinxronizasiyada mənbədəki məlumatla əvəz olunur.

### Axtarış bazada (çox elan üçün)

Supabase → **SQL Editor**: `upgrade-v13.sql`-dən sonra `supabase/upgrade-v14.sql` faylını işə salın. Bundan sonra axtarış, sıralama və saylar bazada hesablanır, sayt isə yalnız göstərdiyi elanları yükləyir (lokal sınaqda 100 000 elanla yoxlanılıb). Fayl işə salınmayıbsa, sayt köhnə qaydada, bütün elanları yükləyərək işləyir.

Ucuz aksesuar və ehtiyat hissələri (arxalıq, ekran, qab, powerbank) məhsulların arxasında göstərilir. Onların söz siyahısı iki yerdədir və birlikdə dəyişdirilməlidir: `accessory_hint()` (`upgrade-v14.sql`) və `ACCESSORY_HINT` (`src/lib/searchEngine.ts`). SQL faylı dəyişəndə onu yenidən işə salın, təkrar işə salmaq təhlükəsizdir.

Söz siyahısı, ballar və qiymət indeksi hər sinxronizasiyanın sonunda yenilənir. Əl ilə yeniləmək üçün SQL Editor-da: `select public.refresh_search_index(true);`

### Məhsulun bütün şəkilləri

Supabase → **SQL Editor**: `supabase/upgrade-v15.sql` faylını işə salın. Bundan sonra hər sinxronizasiya tap.az, turbo.az və promusic.az-ın hər birindən 500-ə qədər elanın bütün şəkillərinin linklərini yığır (əvvəlcə yeni elanlar). Şəkillər kopyalanmır, mənbə saytdan göstərilir. Hamısını birdən yığmaq üçün: `npm run photos` (yarıda dayandırılsa, növbəti dəfə qaldığı yerdən davam edir). Şəkilləri hələ yığılmayan elanda yalnız əsas şəkil görünür.

### Elan şəkilləri

`upgrade-v6.sql`-dən sonra `supabase/upgrade-v7.sql` faylını işə salın: `listings` cədvəlinə `image_url` sütunu və şəkillər üçün Storage qovluğu (`listing-images`) yaradılır. Sonra şəkli üç yolla əlavə etmək olar:

- **Admin paneli → elan formu → Şəkil:** kompüterdən seçin (və ya sürüşdürüb atın) və ya linkini yapışdırın. Böyük şəkillər yükləməzdən əvvəl 1280 px-ə kiçildilir.
- **Cədvəl (CSV):** `şəkil_link` sütununa https:// ilə başlayan link yazın.
- **`npm run scrape`:** turbo.az, bina.az, tap.az, lalafo.az, iTicket və Wolt elanlarının əsas şəkli avtomatik götürülür.

Şəkli olmayan və ya açılmayan elanlarda kateqoriya illüstrasiyası göstərilir. Başqa saytların şəkilləri o saytların serverindən göstərilir: elan silinəndə şəkil də itə bilər, şəkillərin müəllif hüququ isə satıcılara və həmin saytlara məxsusdur.

### AI söhbət tarixçəsi

AI söhbətdə başlıqdakı saat ikonu keçmiş söhbətlərin siyahısını açır: söhbətə qayıtmaq, silmək və ya yeni söhbət başlamaq olar. Hesaba daxil olmuş istifadəçinin söhbətləri bazada saxlanılır. Bunun üçün `upgrade-v7.sql`-dən sonra `supabase/upgrade-v8.sql` faylını işə salın. Bu edilməsə, bütün mesajlar səhifə yenilənəndə bir söhbət kimi görünür. Qonaqların söhbətləri brauzerdə saxlanılır.

### Admin üçün iki addımlı doğrulama (2FA) — ləğv olunub

Admin paneli yalnız şifrə ilə açılır: admin siyahısında olan istifadəçi daxil olan kimi admin hüquqları işləyir. Əvvəllər `upgrade-v6.sql` əlavə olaraq autentifikator kodu tələb edirdi. Onu işə salmısınızsa, ləğv etmək üçün `supabase/upgrade-v10.sql` faylını SQL Editor-da işə salın.

### Saytın sahibi

`supabase/upgrade-v11.sql` bir admin hesabını "sahib" kimi işarələyir: heç bir admin onu adminlikdən çıxara bilməz (adminləri bloklamaq onsuz da olmur). İşə salmazdan əvvəl SQL Editor-da fayldakı `SAHIBIN-EPOCTU@example.com` yerinə öz e-poçtunuzu yazın; e-poçtu fayla yazıb GitHub-a yükləməyin. Sahib işarəsini yalnız SQL Editor-dan dəyişmək olar.

## Qeydlər

- Demo rejimdəki (və `seed.sql`-dəki) bütün elanlar, qiymətlər, reytinqlər və rəylər **nümayiş üçün uydurulmuş məlumatdır**; real bazar məlumatı deyil.
- Supabase və Claude API qoşulmayana qədər "AI" hissəsi brauzerdə işləyən qayda əsaslı mühərrikdir (`src/lib/searchEngine.ts`), xarici API və ya açar tələb etmir.
- Tam məlumat 4 kateqoriyada var. Digər kateqoriyalar (oyunlar, filmlər, geyim və s.) menyuda "Tezliklə" kimi göstərilir.
- Şəkillər yerinə kateqoriyaya uyğun SVG illüstrasiyalar çəkilir, ona görə şəbəkədən şəkil yüklənmir. Yalnız Inter şrifti Google Fonts-dan gəlir (oflayn rejimdə sistem şrifti istifadə olunur).
- Səsli axtarış Web Speech API ilə işləyir (Chrome, Edge).
- Son axtarışlar `localStorage`-də saxlanılır; seçilmişlər hesaba daxil olanda bazada, əks halda `localStorage`-də.

### Rədd edilmiş elanı yenidən göndərmək

Admin elanı rədd edəndə istifadəçi **Elan yerləşdir → Mənim elanlarım** bölməsində elanın yanında **“Düzəlt və yenidən göndər”** düyməsini görür. Düymə elanı formaya yükləyir; istifadəçi onu düzəldib göndərəndə elan yenidən “Yoxlamada” statusuna keçir və admin panelindəki yoxlama siyahısına düşür.

Bunun üçün Supabase **SQL Editor**-da `supabase/upgrade-v13.sql` faylını bir dəfə işə salın. İstifadəçi yalnız öz rədd edilmiş elanını dəyişə bilər; təsdiqlənmiş və ya yoxlamada olan elanı dəyişə, elanı özü təsdiqləyə bilməz.
