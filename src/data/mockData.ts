import {
  Briefcase,
  Building2,
  Car,
  Film,
  Gamepad2,
  Guitar,
  Laptop,
  Landmark,
  Shirt,
  UtensilsCrossed,
} from 'lucide-react';
import type { CategoryId, CategoryMeta, CategoryStats, DataCategoryId, Item, Review } from '../types';

/* ------------------------------------------------------------------ */
/* Kateqoriyalar                                                       */
/* ------------------------------------------------------------------ */

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'cars',
    name: 'Avtomobillər',
    description: 'Yeni və yürüşlü avtomobillər, yanacaq sərfi və etibarlılıq müqayisəsi',
    icon: Car,
    hasData: true,
    metricLabel: 'Yanacaq sərfi',
    metricUnit: 'L/100km',
    lowerIsBetter: true,
    scatterTitle: 'Qiymət vs Yanacaq sərfi',
  },
  {
    id: 'realestate',
    name: 'Evlər və daşınmaz əmlak',
    description: 'Kirayə və satılıq mənzillər, bağ evləri, rayon üzrə qiymətlər',
    icon: Building2,
    hasData: true,
    metricLabel: 'Sahə',
    metricUnit: 'm²',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Sahə',
  },
  {
    id: 'games',
    name: 'Video oyunlar',
    description: 'Konsol və kompüter oyunları: qiymət və tənqidçi balları',
    icon: Gamepad2,
    hasData: true,
    metricLabel: 'Metacritic balı',
    metricUnit: '/100',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Metacritic',
  },
  {
    id: 'movies',
    name: 'Filmlər və əyləncə',
    description: 'Kino biletləri, abunəliklər və tədbirlər',
    icon: Film,
    hasData: true,
    metricLabel: 'Müddət',
    metricUnit: 'dəq',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Müddət',
  },
  {
    id: 'clothing',
    name: 'Geyim',
    description: 'Brend mağazalarında qiymətlər və endirimlər',
    icon: Shirt,
    hasData: true,
    metricLabel: 'Endirim',
    metricUnit: '%',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Endirim',
  },
  {
    id: 'electronics',
    name: 'Elektronika və texnologiya',
    description: 'Noutbuklar: performans, batareya və qiymət müqayisəsi',
    icon: Laptop,
    hasData: true,
    metricLabel: 'Performans balı',
    metricUnit: '/100',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Performans',
  },
  {
    id: 'jobs',
    name: 'İş elanları',
    description: 'Sahələr üzrə maaşlar və vakansiyalar',
    icon: Briefcase,
    hasData: true,
    metricLabel: 'İşçi sayı',
    metricUnit: 'min nəfər',
    lowerIsBetter: false,
    scatterTitle: 'Maaş vs İşçi sayı',
    priceUnit: '/ay',
    priceLabel: 'Maaş',
  },
  {
    id: 'restaurants',
    name: 'Restoranlar',
    description: 'Mətbəx, menyu qiymətləri və orta hesab',
    icon: UtensilsCrossed,
    hasData: true,
    metricLabel: 'Reytinq',
    metricUnit: '/5',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Reytinq',
  },
  {
    id: 'travel',
    name: 'Muzeylər və tarixi yerlər',
    description: 'Muzeylərə, saraylara və tarixi qoruqlara giriş biletləri',
    icon: Landmark,
    hasData: true,
    metricLabel: 'Müddət',
    metricUnit: 'gün',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Müddət',
    priceUnit: '/nəfər',
  },
  {
    id: 'guitars',
    name: 'Musiqi alətləri',
    description: 'Gitaralar və digər musiqi alətləri, səs və keyfiyyət müqayisəsi',
    icon: Guitar,
    hasData: true,
    metricLabel: 'Keyfiyyət balı',
    metricUnit: '/100',
    lowerIsBetter: false,
    scatterTitle: 'Qiymət vs Keyfiyyət',
  },
];

export const DATA_CATEGORIES: DataCategoryId[] = CATEGORIES.map((c) => c.id);

/** Kateqoriyada hazırda neçə elan var (canlı bazadan yükləndikdən sonra da düzgün işləyir). */
export function categoryCount(id: CategoryId): number {
  return categoryStats(id)?.count ?? 0;
}

/** Axtarış bazada aparılanda saylar oradan gəlir: ITEMS yalnız indiyədək göstərilmiş elanları saxlayır */
let serverStats: { categories: Partial<Record<CategoryId, CategoryStats>>; cities: string[] } | null = null;

export function setServerStats(stats: typeof serverStats): void {
  serverStats = stats;
}

/** Kateqoriyada elan yoxdursa, null */
export function categoryStats(id: CategoryId): CategoryStats | null {
  if (serverStats) return serverStats.categories[id] ?? null;
  const list = ITEMS.filter((i) => i.category === id);
  if (!list.length) return null;
  const prices = list.map((i) => i.price).sort((a, b) => a - b);
  /** Yalnız məlumatı olan elanlar üzrə orta (0 = məlumat yoxdur) */
  const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
  return {
    count: list.length,
    min: prices[0],
    median: prices[Math.floor(prices.length / 2)],
    max: prices[prices.length - 1],
    avg: avg(prices) ?? 0,
    avgRent: avg(list.filter((i) => i.deal === 'rent').map((i) => i.price)),
    rating: avg(list.map((i) => i.rating).filter((v) => v > 0)),
    reliability: avg(list.map((i) => i.reliability).filter((v) => v > 0)),
    incomplete: list.filter((i) => !i.city || !i.specs.length || !i.tags.length).length,
  };
}

/** Elanı olan kateqoriyalar */
export const filledCategories = (): DataCategoryId[] => DATA_CATEGORIES.filter((id) => categoryCount(id) > 0);

export const totalCount = (): number => CATEGORIES.reduce((n, c) => n + categoryCount(c.id), 0);

/** Elanlarda rast gəlinən şəhərlər */
export function itemCities(): string[] {
  const all = serverStats ? serverStats.cities : [...new Set(ITEMS.map((i) => i.city).filter(Boolean))];
  return [...all].sort((a, b) => a.localeCompare(b, 'az'));
}

export function getCategory(id: CategoryId | null | undefined): CategoryMeta | null {
  return CATEGORIES.find((c) => c.id === id) ?? null;
}

/* ------------------------------------------------------------------ */
/* Ölkə və şəhərlər                                                    */
/* ------------------------------------------------------------------ */

export const COUNTRIES: { name: string; cities: string[] }[] = [
  { name: 'Azərbaycan', cities: ['Bakı', 'Gəncə', 'Sumqayıt', 'Naxçıvan', 'Xankəndi'] },
];

/* ------------------------------------------------------------------ */
/* Elanlar                                                             */
/* ------------------------------------------------------------------ */

const s = (positive: number, neutral: number, negative: number) => ({ positive, neutral, negative });

const CARS: Item[] = [
  {
    id: 'car-prius', category: 'cars', title: 'Toyota Prius', subtitle: '2017 · 1.8 L hibrid · 98 000 km', brand: 'Toyota',
    price: 27500, city: 'Bakı', rating: 4.8, reviews: 412, reliability: 93, metric: 4.3, hue: 200,
    specs: [{ label: 'Mühərrik', value: '1.8 L hibrid' }, { label: 'Yanacaq sərfi', value: '4.3 L/100km' }, { label: 'Sürətlər qutusu', value: 'Variator' }],
    tags: ['hibrid', 'hetçbek', 'avtomat', 'qənaətcil'], sentiment: s(86, 9, 5),
    pros: ['Şəhərdə çox az yanacaq sərf edir', 'Ehtiyat hissələri Bakıda asan tapılır', 'İkinci əl bazarında tez satılır'],
    cons: ['Batareyanın vəziyyəti alışdan əvvəl yoxlanmalıdır', 'Salonun səs izolyasiyası zəifdir'],
  },
  {
    id: 'car-elantra', category: 'cars', title: 'Hyundai Elantra', subtitle: '2018 · 1.6 L benzin · 76 000 km', brand: 'Hyundai',
    price: 26900, city: 'Bakı', rating: 4.5, reviews: 356, reliability: 86, metric: 6.8, hue: 215,
    specs: [{ label: 'Mühərrik', value: '1.6 L benzin' }, { label: 'Yanacaq sərfi', value: '6.8 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'avtomat'], sentiment: s(80, 13, 7),
    pros: ['Geniş salon və baqaj', 'Servis xərcləri münasibdir', 'Zəngin komplektasiya'],
    cons: ['Zavod boyası nazikdir', 'Sərt asqı pis yolda hiss olunur'],
  },
  {
    id: 'car-corolla', category: 'cars', title: 'Toyota Corolla', subtitle: '2019 · 1.6 L benzin · 64 000 km', brand: 'Toyota',
    price: 29500, city: 'Bakı', rating: 4.7, reviews: 388, reliability: 92, metric: 6.3, hue: 190,
    specs: [{ label: 'Mühərrik', value: '1.6 L benzin' }, { label: 'Yanacaq sərfi', value: '6.3 L/100km' }, { label: 'Sürətlər qutusu', value: 'Variator' }],
    tags: ['sedan', 'benzin', 'avtomat'], sentiment: s(85, 10, 5),
    pros: ['Uzunmüddətli istismarda az problem yaradır', 'Dəyərini yaxşı saxlayır', 'Təhlükəsizlik sistemləri standartdır'],
    cons: ['Dinamikası sakitdir', 'Qiyməti rəqiblərdən bir qədər yüksəkdir'],
  },
  {
    id: 'car-rio', category: 'cars', title: 'Kia Rio', subtitle: '2019 · 1.6 L benzin · 82 000 km', brand: 'Kia',
    price: 21800, city: 'Sumqayıt', rating: 4.4, reviews: 291, reliability: 84, metric: 6.4, hue: 230,
    specs: [{ label: 'Mühərrik', value: '1.6 L benzin' }, { label: 'Yanacaq sərfi', value: '6.4 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'avtomat'], sentiment: s(78, 14, 8),
    pros: ['Münasib qiymət', 'Ucuz ehtiyat hissələri', 'Şəhər üçün rahat ölçü'],
    cons: ['Arxa sıra dardır', 'Yüksək sürətdə küy artır'],
  },
  {
    id: 'car-accent', category: 'cars', title: 'Hyundai Accent', subtitle: '2020 · 1.4 L benzin · 58 000 km', brand: 'Hyundai',
    price: 23400, city: 'Gəncə', rating: 4.3, reviews: 244, reliability: 83, metric: 5.9, hue: 245,
    specs: [{ label: 'Mühərrik', value: '1.4 L benzin' }, { label: 'Yanacaq sərfi', value: '5.9 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'avtomat', 'qənaətcil'], sentiment: s(77, 15, 8),
    pros: ['Az yanacaq sərfi', 'Sadə və ucuz texniki xidmət', 'Yeni buraxılış ili'],
    cons: ['Mühərrik gücü trasda azlıq edir', 'Sadə salon materialları'],
  },
  {
    id: 'car-fusion', category: 'cars', title: 'Ford Fusion Hybrid', subtitle: '2016 · 2.0 L hibrid · 121 000 km', brand: 'Ford',
    price: 22900, city: 'Bakı', rating: 4.2, reviews: 198, reliability: 78, metric: 5.6, hue: 205,
    specs: [{ label: 'Mühərrik', value: '2.0 L hibrid' }, { label: 'Yanacaq sərfi', value: '5.6 L/100km' }, { label: 'Sürətlər qutusu', value: 'Variator' }],
    tags: ['hibrid', 'sedan', 'avtomat', 'qənaətcil'], sentiment: s(72, 17, 11),
    pros: ['Biznes sinif rahatlığı', 'Böyük sedan üçün az sərfiyyat', 'Sakit salon'],
    cons: ['Bəzi hissələr sifarişlə gəlir', 'Baqajın bir hissəsini batareya tutur'],
  },
  {
    id: 'car-cruze', category: 'cars', title: 'Chevrolet Cruze', subtitle: '2015 · 1.4 L turbo · 134 000 km', brand: 'Chevrolet',
    price: 16500, city: 'Bakı', rating: 3.9, reviews: 267, reliability: 68, metric: 6.9, hue: 260,
    specs: [{ label: 'Mühərrik', value: '1.4 L turbo' }, { label: 'Yanacaq sərfi', value: '6.9 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'turbo', 'avtomat'], sentiment: s(61, 20, 19),
    pros: ['Büdcəyə uyğun qiymət', 'Dayanıqlı kuzov', 'Yaxşı yol tutuşu'],
    cons: ['Turbo və soyutma sistemi diqqət tələb edir', 'Sürətlər qutusu ilə bağlı şikayətlər var'],
  },
  {
    id: 'car-byd', category: 'cars', title: 'BYD Qin Plus DM-i', subtitle: '2023 · 1.5 L plug-in hibrid · 21 000 km', brand: 'BYD',
    price: 33000, city: 'Bakı', rating: 4.6, reviews: 173, reliability: 85, metric: 3.8, hue: 185,
    specs: [{ label: 'Mühərrik', value: '1.5 L plug-in hibrid' }, { label: 'Yanacaq sərfi', value: '3.8 L/100km' }, { label: 'Sürətlər qutusu', value: 'E-CVT' }],
    tags: ['hibrid', 'sedan', 'avtomat', 'qənaətcil', 'plug-in'], sentiment: s(83, 11, 6),
    pros: ['Ən az yanacaq sərfi', 'Müasir multimedia və təchizat', 'Demək olar ki, yeni avtomobil'],
    cons: ['İkinci əl bazarı hələ formalaşır', 'Rəsmi servis məntəqələri azdır'],
  },
  {
    id: 'car-sportage', category: 'cars', title: 'Kia Sportage', subtitle: '2018 · 2.0 L benzin · 88 000 km', brand: 'Kia',
    price: 38500, city: 'Bakı', rating: 4.5, reviews: 302, reliability: 85, metric: 8.2, hue: 220,
    specs: [{ label: 'Mühərrik', value: '2.0 L benzin' }, { label: 'Yanacaq sərfi', value: '8.2 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['suv', 'krossover', 'benzin', 'avtomat'], sentiment: s(81, 12, 7),
    pros: ['Hündür oturuş və geniş salon', 'Ailə üçün praktik', 'Tam ötürücü variantı var'],
    cons: ['Şəhərdə sərfiyyat yüksəkdir', 'Arxa görünüş məhduddur'],
  },
  {
    id: 'car-camry', category: 'cars', title: 'Toyota Camry', subtitle: '2020 · 2.5 L benzin · 52 000 km', brand: 'Toyota',
    price: 46000, city: 'Bakı', rating: 4.8, reviews: 451, reliability: 94, metric: 7.4, hue: 195,
    specs: [{ label: 'Mühərrik', value: '2.5 L benzin' }, { label: 'Yanacaq sərfi', value: '7.4 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'avtomat', 'biznes'], sentiment: s(88, 8, 4),
    pros: ['Yüksək etibarlılıq', 'Rahat və sakit salon', 'Bazarda həmişə tələb var'],
    cons: ['Yüksək qiymət', 'Sığorta və vergi xərcləri çoxdur'],
  },
  {
    id: 'car-c200', category: 'cars', title: 'Mercedes-Benz C 200', subtitle: '2016 · 2.0 L turbo · 109 000 km', brand: 'Mercedes',
    price: 41500, city: 'Bakı', rating: 4.3, reviews: 229, reliability: 74, metric: 7.0, hue: 235,
    specs: [{ label: 'Mühərrik', value: '2.0 L turbo' }, { label: 'Yanacaq sərfi', value: '7.0 L/100km' }, { label: 'Sürətlər qutusu', value: 'Avtomat' }],
    tags: ['sedan', 'benzin', 'turbo', 'avtomat', 'premium'], sentiment: s(74, 14, 12),
    pros: ['Premium salon', 'Güclü dinamika', 'Təhlükəsizlik avadanlığı zəngindir'],
    cons: ['Servis və hissələr bahadır', 'Elektronika ilə bağlı şikayətlər var'],
  },
  {
    id: 'car-niva', category: 'cars', title: 'Lada Niva Legend', subtitle: '2021 · 1.7 L benzin · 39 000 km', brand: 'Lada',
    price: 17800, city: 'Naxçıvan', rating: 4.0, reviews: 187, reliability: 71, metric: 9.9, hue: 150,
    specs: [{ label: 'Mühərrik', value: '1.7 L benzin' }, { label: 'Yanacaq sərfi', value: '9.9 L/100km' }, { label: 'Sürətlər qutusu', value: 'Mexanika' }],
    tags: ['suv', 'yolsuzluq', 'benzin', 'mexanika'], sentiment: s(66, 19, 15),
    pros: ['Dağ və kənd yollarında keçicilik', 'Hər ustada təmir olunur', 'Ucuz hissələr'],
    cons: ['Yüksək yanacaq sərfi', 'Rahatlıq və səs izolyasiyası zəifdir'],
  },
];

const HOMES: Item[] = [
  {
    id: 'home-nerimanov', category: 'realestate', title: 'Nərimanovda 2 otaqlı mənzil', subtitle: 'Kirayə · Gənclik metrosuna 6 dəqiqə', brand: 'Nərimanov',
    price: 900, priceUnit: '/ay', city: 'Bakı', rating: 4.6, reviews: 38, reliability: 90, metric: 65, hue: 28, deal: 'rent', rooms: 2,
    specs: [{ label: 'Sahə', value: '65 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '7 / 16' }],
    tags: ['mənzil', 'yeni tikili', 'metro', 'təmirli'], sentiment: s(84, 11, 5),
    pros: ['Metro və parka yaxındır', 'Təzə təmir, mebelli', 'Ev sahibi müqavilə ilə verir'],
    cons: ['Dayanacaq yeri məhduddur', 'Kommunal xərclər qiymətə daxil deyil'],
  },
  {
    id: 'home-yasamal-rent', category: 'realestate', title: 'Yasamalda 3 otaqlı mənzil', subtitle: 'Kirayə · İnşaatçılar metrosu yaxınlığı', brand: 'Yasamal',
    price: 1300, priceUnit: '/ay', city: 'Bakı', rating: 4.4, reviews: 27, reliability: 85, metric: 95, hue: 18, deal: 'rent', rooms: 3,
    specs: [{ label: 'Sahə', value: '95 m²' }, { label: 'Otaq', value: '3 otaq' }, { label: 'Mərtəbə', value: '11 / 18' }],
    tags: ['mənzil', 'yeni tikili', 'metro', 'ailə'], sentiment: s(79, 14, 7),
    pros: ['Ailə üçün geniş planlaşdırma', 'Məktəb və bağça yaxındır', 'Kombi istilik sistemi'],
    cons: ['Pik saatlarda tıxac', 'Lift tez-tez təmirə dayanır'],
  },
  {
    id: 'home-xetai', category: 'realestate', title: 'Xətaidə 1 otaqlı mənzil', subtitle: 'Kirayə · Ağ Şəhər tərəf', brand: 'Xətai',
    price: 600, priceUnit: '/ay', city: 'Bakı', rating: 4.2, reviews: 44, reliability: 82, metric: 45, hue: 36, deal: 'rent', rooms: 1,
    specs: [{ label: 'Sahə', value: '45 m²' }, { label: 'Otaq', value: '1 otaq' }, { label: 'Mərtəbə', value: '4 / 9' }],
    tags: ['mənzil', 'tələbə', 'büdcə'], sentiment: s(74, 17, 9),
    pros: ['Büdcəyə uyğun', 'Tələbə və tək yaşayanlar üçün rahat', 'Mərkəzə 15 dəqiqə'],
    cons: ['Köhnə tikili', 'Kondisioner yalnız bir otaqdadır'],
  },
  {
    id: 'home-sebail', category: 'realestate', title: 'Səbaildə dəniz mənzərəli mənzil', subtitle: 'Kirayə · Bulvar yaxınlığı', brand: 'Səbail',
    price: 2500, priceUnit: '/ay', city: 'Bakı', rating: 4.9, reviews: 19, reliability: 91, metric: 130, hue: 200, deal: 'rent', rooms: 3,
    specs: [{ label: 'Sahə', value: '130 m²' }, { label: 'Otaq', value: '3 otaq' }, { label: 'Mərtəbə', value: '14 / 20' }],
    tags: ['mənzil', 'premium', 'dəniz mənzərəsi', 'yeni tikili'], sentiment: s(90, 7, 3),
    pros: ['Xəzər mənzərəsi', 'Mühafizə və yeraltı dayanacaq', 'Dizayner təmiri'],
    cons: ['Yüksək qiymət', 'Depozit iki aylıq tələb olunur'],
  },
  {
    id: 'home-sumqayit', category: 'realestate', title: 'Sumqayıtda 2 otaqlı mənzil', subtitle: 'Kirayə · 9-cu mikrorayon', brand: 'Sumqayıt',
    price: 450, priceUnit: '/ay', city: 'Sumqayıt', rating: 4.1, reviews: 31, reliability: 80, metric: 60, hue: 48, deal: 'rent', rooms: 2,
    specs: [{ label: 'Sahə', value: '60 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '3 / 9' }],
    tags: ['mənzil', 'büdcə'], sentiment: s(72, 18, 10),
    pros: ['Bakıdan xeyli ucuzdur', 'Dənizkənarı parka piyada məsafə', 'Sakit məhəllə'],
    cons: ['Bakıya gediş-gəliş vaxt aparır', 'Orta təmir'],
  },
  {
    id: 'home-gence', category: 'realestate', title: 'Gəncədə 3 otaqlı mənzil', subtitle: 'Kirayə · Şəhər mərkəzi', brand: 'Gəncə',
    price: 500, priceUnit: '/ay', city: 'Gəncə', rating: 4.5, reviews: 22, reliability: 86, metric: 90, hue: 12, deal: 'rent', rooms: 3,
    specs: [{ label: 'Sahə', value: '90 m²' }, { label: 'Otaq', value: '3 otaq' }, { label: 'Mərtəbə', value: '2 / 5' }],
    tags: ['mənzil', 'ailə', 'mərkəz'], sentiment: s(81, 13, 6),
    pros: ['Mərkəzdə geniş mənzil', 'Hündür tavanlar', 'Münasib qiymət'],
    cons: ['Lift yoxdur', 'Mebelin bir hissəsi köhnədir'],
  },
  {
    id: 'home-xankendi', category: 'realestate', title: 'Xankəndidə 2 otaqlı mənzil', subtitle: 'Kirayə · Universitet yaxınlığı', brand: 'Xankəndi',
    price: 400, priceUnit: '/ay', city: 'Xankəndi', rating: 4.3, reviews: 9, reliability: 78, metric: 70, hue: 140, deal: 'rent', rooms: 2,
    specs: [{ label: 'Sahə', value: '70 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '3 / 5' }],
    tags: ['mənzil', 'təmirli'], sentiment: s(76, 17, 7),
    pros: ['Təmiz hava və sakit mühit', 'Yeni təmir', 'Universitetə piyada məsafə'],
    cons: ['Rəy sayı azdır', 'Elan seçimi məhduddur'],
  },
  {
    id: 'home-istanbul', category: 'realestate', title: 'Kadıköydə 2 otaqlı mənzil', subtitle: 'Kirayə · Moda sahilinə 10 dəqiqə', brand: 'Kadıköy',
    price: 2100, priceUnit: '/ay', city: 'İstanbul', rating: 4.5, reviews: 16, reliability: 83, metric: 85, hue: 330, deal: 'rent', rooms: 2,
    specs: [{ label: 'Sahə', value: '85 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '3 / 6' }],
    tags: ['mənzil', 'mərkəz', 'metro'], sentiment: s(80, 13, 7),
    pros: ['Bərə və metroya yaxın', 'Canlı məhəllə', 'Mebelli təhvil verilir'],
    cons: ['Qiymət AZN-ə çevrilib, məzənnədən asılıdır', 'Bina köhnədir'],
  },
  {
    id: 'home-yasamal-sale', category: 'realestate', title: 'Yasamalda yeni tikili mənzil', subtitle: 'Satılır · Kupça var', brand: 'Yasamal',
    price: 195000, city: 'Bakı', rating: 4.6, reviews: 24, reliability: 89, metric: 78, hue: 265, deal: 'sale', rooms: 2,
    specs: [{ label: 'Sahə', value: '78 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '9 / 17' }],
    tags: ['mənzil', 'yeni tikili', 'kupça', 'ipoteka'], sentiment: s(83, 11, 6),
    pros: ['Çıxarış (kupça) hazırdır', 'İpotekaya yararlıdır', 'Qaz, su, işıq daimidir'],
    cons: ['Həyət sahəsi kiçikdir', 'Təmirsiz təhvil verilir'],
  },
  {
    id: 'home-nesimi', category: 'realestate', title: 'Nəsimidə 3 otaqlı mənzil', subtitle: 'Satılır · 28 May metrosu yaxınlığı', brand: 'Nəsimi',
    price: 285000, city: 'Bakı', rating: 4.7, reviews: 18, reliability: 90, metric: 110, hue: 280, deal: 'sale', rooms: 3,
    specs: [{ label: 'Sahə', value: '110 m²' }, { label: 'Otaq', value: '3 otaq' }, { label: 'Mərtəbə', value: '6 / 12' }],
    tags: ['mənzil', 'mərkəz', 'metro', 'təmirli', 'kupça'], sentiment: s(85, 10, 5),
    pros: ['Şəhərin mərkəzi', 'Əla təmir', 'Kirayə gəliri potensialı yüksəkdir'],
    cons: ['Yüksək qiymət', 'Dayanacaq ödənişlidir'],
  },
  {
    id: 'home-masazir', category: 'realestate', title: 'Masazırda 2 otaqlı mənzil', subtitle: 'Satılır · Yaşayış kompleksi', brand: 'Abşeron',
    price: 78000, city: 'Bakı', rating: 4.0, reviews: 41, reliability: 76, metric: 55, hue: 300, deal: 'sale', rooms: 2,
    specs: [{ label: 'Sahə', value: '55 m²' }, { label: 'Otaq', value: '2 otaq' }, { label: 'Mərtəbə', value: '5 / 10' }],
    tags: ['mənzil', 'yeni tikili', 'büdcə'], sentiment: s(68, 19, 13),
    pros: ['İlk ev üçün əlçatan qiymət', 'Hissə-hissə ödəniş mümkündür', 'Yeni bina'],
    cons: ['Mərkəzdən uzaqdır', 'Sənədləşmə mərhələsi yoxlanmalıdır'],
  },
  {
    id: 'home-merdekan', category: 'realestate', title: 'Mərdəkanda bağ evi', subtitle: 'Satılır · 6 sot torpaq, hovuz', brand: 'Mərdəkan',
    price: 240000, city: 'Bakı', rating: 4.8, reviews: 14, reliability: 88, metric: 180, hue: 120, deal: 'sale', rooms: 4,
    specs: [{ label: 'Sahə', value: '180 m²' }, { label: 'Otaq', value: '4 otaq' }, { label: 'Torpaq', value: '6 sot' }],
    tags: ['bağ evi', 'villa', 'hovuz', 'kupça'], sentiment: s(88, 8, 4),
    pros: ['Hovuz və meyvə bağı', 'Dənizə 10 dəqiqə', 'Bütün kommunal xətlər çəkilib'],
    cons: ['Qışda istilik xərci yüksəkdir', 'Yayda yolda tıxac olur'],
  },
  {
    id: 'home-naxcivan', category: 'realestate', title: 'Naxçıvanda 3 otaqlı mənzil', subtitle: 'Satılır · Şəhər mərkəzi', brand: 'Naxçıvan',
    price: 95000, city: 'Naxçıvan', rating: 4.4, reviews: 11, reliability: 84, metric: 100, hue: 60, deal: 'sale', rooms: 3,
    specs: [{ label: 'Sahə', value: '100 m²' }, { label: 'Otaq', value: '3 otaq' }, { label: 'Mərtəbə', value: '4 / 9' }],
    tags: ['mənzil', 'mərkəz', 'təmirli', 'kupça'], sentiment: s(79, 15, 6),
    pros: ['Geniş otaqlar', 'Təmiz və abad məhəllə', 'Qiymət Bakıdan xeyli aşağıdır'],
    cons: ['Bazar likvidliyi zəifdir', 'İpoteka seçimi azdır'],
  },
];

const LAPTOPS: Item[] = [
  {
    id: 'lap-air', category: 'electronics', title: 'Apple MacBook Air 13 M3', subtitle: '8 GB · 256 GB SSD · 13.6" Liquid Retina', brand: 'Apple',
    price: 2399, city: 'Bakı', rating: 4.8, reviews: 534, reliability: 94, metric: 86, hue: 215,
    specs: [{ label: 'Prosessor', value: 'Apple M3' }, { label: 'Yaddaş', value: '8 GB / 256 GB' }, { label: 'Ekran', value: '13.6" 2560×1664' }],
    tags: ['macbook', 'ultrabuk', 'yüngül', 'ofis'], sentiment: s(89, 7, 4),
    pros: ['18 saata qədər batareya', 'Ventilyatorsuz, tam səssiz', 'Çox keyfiyyətli ekran'],
    cons: ['Baza modeldə 8 GB yaddaş', 'Port sayı azdır'],
  },
  {
    id: 'lap-ideapad', category: 'electronics', title: 'Lenovo IdeaPad Slim 3', subtitle: '16 GB · 512 GB SSD · 15.6" IPS', brand: 'Lenovo',
    price: 1149, city: 'Bakı', rating: 4.5, reviews: 412, reliability: 86, metric: 68, hue: 230,
    specs: [{ label: 'Prosessor', value: 'Intel Core i5-13420H' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '15.6" Full HD' }],
    tags: ['ofis', 'tələbə', 'büdcə'], sentiment: s(81, 12, 7),
    pros: ['Qiymətinə görə güclü prosessor', '16 GB yaddaş hazır gəlir', 'Rahat klaviatura'],
    cons: ['Ekranın parlaqlığı ortadır', 'Plastik korpus'],
  },
  {
    id: 'lap-vivobook', category: 'electronics', title: 'ASUS Vivobook 15', subtitle: '8 GB · 512 GB SSD · 15.6" IPS', brand: 'ASUS',
    price: 999, city: 'Bakı', rating: 4.3, reviews: 367, reliability: 81, metric: 61, hue: 250,
    specs: [{ label: 'Prosessor', value: 'AMD Ryzen 5 7520U' }, { label: 'Yaddaş', value: '8 GB / 512 GB' }, { label: 'Ekran', value: '15.6" Full HD' }],
    tags: ['ofis', 'tələbə', 'büdcə'], sentiment: s(76, 15, 9),
    pros: ['1000 AZN-dən aşağı qiymət', 'Yüngül korpus', 'Sürətli SSD'],
    cons: ['Yaddaş lövhəyə lehimlənib', 'Dinamiklər zəifdir'],
  },
  {
    id: 'lap-modern', category: 'electronics', title: 'MSI Modern 14', subtitle: '8 GB · 256 GB SSD · 14" IPS', brand: 'MSI',
    price: 749, city: 'Gəncə', rating: 4.0, reviews: 188, reliability: 76, metric: 48, hue: 270,
    specs: [{ label: 'Prosessor', value: 'Intel Core i3-1215U' }, { label: 'Yaddaş', value: '8 GB / 256 GB' }, { label: 'Ekran', value: '14" Full HD' }],
    tags: ['ofis', 'tələbə', 'büdcə', 'yüngül'], sentiment: s(68, 20, 12),
    pros: ['Ən ucuz seçim', 'Cəmi 1.4 kq', 'Gündəlik işlər üçün kifayətdir'],
    cons: ['Ağır proqramlarda ləngiyir', 'Kiçik həcmli SSD'],
  },
  {
    id: 'lap-pavilion', category: 'electronics', title: 'HP Pavilion 15', subtitle: '16 GB · 512 GB SSD · 15.6" IPS', brand: 'HP',
    price: 1699, city: 'Bakı', rating: 4.4, reviews: 276, reliability: 83, metric: 74, hue: 200,
    specs: [{ label: 'Prosessor', value: 'Intel Core i7-1355U' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '15.6" Full HD' }],
    tags: ['ofis', 'multimedia'], sentiment: s(78, 14, 8),
    pros: ['Metal korpus', 'Yaxşı səs sistemi', 'Sürətli şarj'],
    cons: ['Yük altında qızır', 'Qiyməti xüsusiyyətlərinə görə yüksəkdir'],
  },
  {
    id: 'lap-nitro', category: 'electronics', title: 'Acer Nitro V 15', subtitle: '16 GB · 512 GB SSD · RTX 4050', brand: 'Acer',
    price: 1999, city: 'Bakı', rating: 4.5, reviews: 298, reliability: 82, metric: 84, hue: 350,
    specs: [{ label: 'Prosessor', value: 'Intel Core i5-13420H' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '15.6" 144 Hz' }],
    tags: ['oyun', 'rtx', 'gaming'], sentiment: s(80, 12, 8),
    pros: ['2000 AZN-ə RTX 4050', '144 Hz ekran', 'Yaddaşı artırmaq asandır'],
    cons: ['Batareya 4 saata yaxın gedir', 'Ventilyator səslidir'],
  },
  {
    id: 'lap-tuf', category: 'electronics', title: 'ASUS TUF Gaming A15', subtitle: '16 GB · 512 GB SSD · RTX 3050', brand: 'ASUS',
    price: 1849, city: 'Sumqayıt', rating: 4.4, reviews: 331, reliability: 84, metric: 79, hue: 20,
    specs: [{ label: 'Prosessor', value: 'AMD Ryzen 7 7435HS' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '15.6" 144 Hz' }],
    tags: ['oyun', 'rtx', 'gaming'], sentiment: s(79, 13, 8),
    pros: ['Möhkəm korpus', 'Güclü 8 nüvəli prosessor', 'Yaxşı soyutma'],
    cons: ['Ekranın rəng əhatəsi dardır', 'Ağırdır (2.3 kq)'],
  },
  {
    id: 'lap-legion', category: 'electronics', title: 'Lenovo Legion 5', subtitle: '16 GB · 1 TB SSD · RTX 4060', brand: 'Lenovo',
    price: 2799, city: 'Bakı', rating: 4.7, reviews: 259, reliability: 90, metric: 93, hue: 190,
    specs: [{ label: 'Prosessor', value: 'AMD Ryzen 7 7735HS' }, { label: 'Yaddaş', value: '16 GB / 1 TB' }, { label: 'Ekran', value: '15.6" 2K 165 Hz' }],
    tags: ['oyun', 'rtx', 'gaming', 'premium'], sentiment: s(87, 8, 5),
    pros: ['Ən yüksək performans', '2K 165 Hz ekran', 'Sakit və effektiv soyutma'],
    cons: ['Bahadır', 'Adapteri böyük və ağırdır'],
  },
  {
    id: 'lap-xps', category: 'electronics', title: 'Dell XPS 13', subtitle: '16 GB · 512 GB SSD · 13.4" FHD+', brand: 'Dell',
    price: 2999, city: 'Bakı', rating: 4.5, reviews: 164, reliability: 87, metric: 80, hue: 240,
    specs: [{ label: 'Prosessor', value: 'Intel Core Ultra 7 155H' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '13.4" 1920×1200' }],
    tags: ['ultrabuk', 'yüngül', 'premium', 'ofis'], sentiment: s(80, 12, 8),
    pros: ['Kompakt alüminium korpus', 'Çərçivəsiz ekran', 'Rahat klaviatura'],
    cons: ['Yalnız 2 USB-C portu', 'Qiymət yüksəkdir'],
  },
  {
    id: 'lap-matebook', category: 'electronics', title: 'Huawei MateBook D 16', subtitle: '16 GB · 512 GB SSD · 16" IPS', brand: 'Huawei',
    price: 1299, city: 'Bakı', rating: 4.4, reviews: 223, reliability: 82, metric: 70, hue: 170,
    specs: [{ label: 'Prosessor', value: 'Intel Core i5-12450H' }, { label: 'Yaddaş', value: '16 GB / 512 GB' }, { label: 'Ekran', value: '16" 1920×1200' }],
    tags: ['ofis', 'tələbə', 'multimedia'], sentiment: s(79, 14, 7),
    pros: ['Böyük 16:10 ekran', 'Metal korpus', 'Barmaq izi skaneri'],
    cons: ['Veb-kameranın keyfiyyəti ortadır', 'Zəmanət servisi yalnız Bakıdadır'],
  },
];

const GUITARS: Item[] = [
  {
    id: 'gtr-pacifica', category: 'guitars', title: 'Yamaha Pacifica 112V', subtitle: 'HSS · Ağcaqayın gövdə · Tremolo', brand: 'Yamaha',
    price: 690, city: 'Bakı', rating: 4.8, reviews: 214, reliability: 93, metric: 88, hue: 24,
    specs: [{ label: 'Pikaplar', value: 'HSS (Alnico V)' }, { label: 'Gövdə', value: 'Ağcaqayın (alder)' }, { label: 'Qrif', value: 'Ağcaqovaq / palisandr' }],
    tags: ['hss', 'stratocaster tipli', 'başlanğıc', 'universal'], sentiment: s(90, 7, 3),
    pros: ['Bu qiymətə ən stabil yığım keyfiyyəti', 'HSS ilə roksdan blüzə qədər hər janr', 'Kökü yaxşı saxlayır'],
    cons: ['Zavod simləri tez dəyişdirilməlidir', 'Rəng seçimi azdır'],
  },
  {
    id: 'gtr-sonic', category: 'guitars', title: 'Squier Sonic Stratocaster', subtitle: 'SSS · Qovaq gövdə · Tremolo', brand: 'Squier',
    price: 420, city: 'Bakı', rating: 4.4, reviews: 187, reliability: 82, metric: 72, hue: 350,
    specs: [{ label: 'Pikaplar', value: 'SSS (keramik)' }, { label: 'Gövdə', value: 'Qovaq (poplar)' }, { label: 'Qrif', value: 'Ağcaqovaq' }],
    tags: ['sss', 'stratocaster', 'başlanğıc', 'büdcə', 'fender'], sentiment: s(79, 14, 7),
    pros: ['Klassik Strat səsi ucuz qiymətə', 'Yüngül gövdə', 'İncə, rahat qrif'],
    cons: ['Kök mexanizmləri sadədir', 'Pikaplar yüksək gain-də küy verir'],
  },
  {
    id: 'gtr-cv-tele', category: 'guitars', title: "Squier Classic Vibe '50s Telecaster", subtitle: 'SS · Şam gövdə · Sabit körpü', brand: 'Squier',
    price: 950, city: 'Bakı', rating: 4.7, reviews: 142, reliability: 90, metric: 87, hue: 45,
    specs: [{ label: 'Pikaplar', value: 'SS (Alnico)' }, { label: 'Gövdə', value: 'Şam (pine)' }, { label: 'Qrif', value: 'Ağcaqovaq' }],
    tags: ['ss', 'telecaster', 'vintaj', 'fender'], sentiment: s(87, 9, 4),
    pros: ['Alnico pikaplarla əsl Tele cingiltisi', 'Sabit körpü kökü yaxşı saxlayır', 'Vintaj görünüş'],
    cons: ['Parlaq laklı qrif hər kəsə uyğun deyil', 'Bir qədər ağırdır'],
  },
  {
    id: 'gtr-grx', category: 'guitars', title: 'Ibanez GRX70QA', subtitle: 'HSH · Qovaq gövdə · Tremolo', brand: 'Ibanez',
    price: 480, city: 'Gəncə', rating: 4.3, reviews: 163, reliability: 80, metric: 70, hue: 265,
    specs: [{ label: 'Pikaplar', value: 'HSH (Infinity R)' }, { label: 'Gövdə', value: 'Qovaq (poplar)' }, { label: 'Qrif', value: 'Ağcaqovaq / cənnət ağacı' }],
    tags: ['hsh', 'superstrat', 'metal', 'başlanğıc', 'büdcə'], sentiment: s(76, 15, 9),
    pros: ['Sürətli, nazik qrif', 'HSH ilə geniş səs palitrası', 'Cəlbedici üz qatı'],
    cons: ['Tremolo aktiv istifadədə kökü pozur', 'Pikaplar ortadır'],
  },
  {
    id: 'gtr-rg421', category: 'guitars', title: 'Ibanez RG421', subtitle: 'HH · Meranti gövdə · Sabit körpü', brand: 'Ibanez',
    price: 870, city: 'Bakı', rating: 4.6, reviews: 121, reliability: 88, metric: 84, hue: 285,
    specs: [{ label: 'Pikaplar', value: 'HH (Quantum)' }, { label: 'Gövdə', value: 'Meranti' }, { label: 'Qrif', value: 'Wizard III ağcaqovaq' }],
    tags: ['hh', 'superstrat', 'metal', 'rok'], sentiment: s(84, 10, 6),
    pros: ['Metal və ağır rok üçün ideal', 'Sabit körpü ilə stabil kök', '24 pərdə'],
    cons: ['Təmiz səsdə xarakteri zəifdir', 'Çox nazik qrif alışqanlıq tələb edir'],
  },
  {
    id: 'gtr-sg', category: 'guitars', title: 'Epiphone SG Standard', subtitle: 'HH · Mahogani gövdə · Tune-o-matic', brand: 'Epiphone',
    price: 980, city: 'Bakı', rating: 4.6, reviews: 134, reliability: 87, metric: 85, hue: 0,
    specs: [{ label: 'Pikaplar', value: 'HH (Alnico Classic PRO)' }, { label: 'Gövdə', value: 'Mahogani' }, { label: 'Qrif', value: 'Mahogani / laurel' }],
    tags: ['hh', 'sg', 'rok', 'gibson tipli'], sentiment: s(85, 10, 5),
    pros: ['İsti, dolğun rok səsi', 'Yüngül mahogani gövdə', 'Yuxarı pərdələrə rahat çıxış'],
    cons: ['Qrif tərəfə ağırlıq edir', 'Qoz hissəsi sazlama tələb edə bilər'],
  },
  {
    id: 'gtr-lp', category: 'guitars', title: 'Epiphone Les Paul Standard 50s', subtitle: 'HH · Mahogani gövdə · Ağcaqovaq üz', brand: 'Epiphone',
    price: 1250, city: 'Bakı', rating: 4.8, reviews: 156, reliability: 91, metric: 91, hue: 38,
    specs: [{ label: 'Pikaplar', value: 'HH (ProBucker)' }, { label: 'Gövdə', value: 'Mahogani + ağcaqovaq üz' }, { label: 'Qrif', value: "Mahogani, '50s profil" }],
    tags: ['hh', 'les paul', 'rok', 'blüz', 'gibson tipli'], sentiment: s(89, 7, 4),
    pros: ['Uzun sustain və qalın səs', 'ProBucker pikaplar Gibson xarakterinə yaxındır', 'Yüksək yığım keyfiyyəti'],
    cons: ['4 kq-a yaxın çəki', 'Yoğun qrif kiçik əllər üçün çətindir'],
  },
  {
    id: 'gtr-player', category: 'guitars', title: 'Fender Player Stratocaster', subtitle: 'SSS · Ağcaqayın gövdə · 2 nöqtəli tremolo', brand: 'Fender',
    price: 1890, city: 'Bakı', rating: 4.9, reviews: 203, reliability: 95, metric: 95, hue: 205,
    specs: [{ label: 'Pikaplar', value: 'SSS (Player Alnico 5)' }, { label: 'Gövdə', value: 'Ağcaqayın (alder)' }, { label: 'Qrif', value: 'Ağcaqovaq, Modern C' }],
    tags: ['sss', 'stratocaster', 'peşəkar', 'premium'], sentiment: s(92, 5, 3),
    pros: ['Əsl Fender səsi və hissi', 'Səhnə və studiya səviyyəsi', 'Dəyərini saxlayır'],
    cons: ['Qiymət başlanğıc üçün yüksəkdir', 'Çanta dəstə daxil deyil'],
  },
  {
    id: 'gtr-hb', category: 'guitars', title: 'Harley Benton ST-20', subtitle: 'SSS · Cökə gövdə · Tremolo', brand: 'Harley Benton',
    price: 290, city: 'Sumqayıt', rating: 4.0, reviews: 98, reliability: 72, metric: 60, hue: 160,
    specs: [{ label: 'Pikaplar', value: 'SSS (keramik)' }, { label: 'Gövdə', value: 'Cökə (basswood)' }, { label: 'Qrif', value: 'Ağcaqovaq / roseacer' }],
    tags: ['sss', 'stratocaster tipli', 'başlanğıc', 'büdcə'], sentiment: s(69, 19, 12),
    pros: ['Ən ucuz giriş nöqtəsi', 'Modifikasiya üçün yaxşı baza', 'Qiymətinə görə səliqəli yığım'],
    cons: ['Pərdə ucları cilalanma tələb edə bilər', 'Elektronikası sadədir'],
  },
  {
    id: 'gtr-cort', category: 'guitars', title: 'Cort X100', subtitle: 'HSH · Meranti gövdə · Tremolo', brand: 'Cort',
    price: 390, city: 'Bakı', rating: 4.2, reviews: 117, reliability: 79, metric: 67, hue: 310,
    specs: [{ label: 'Pikaplar', value: 'HSH (Powersound)' }, { label: 'Gövdə', value: 'Meranti' }, { label: 'Qrif', value: 'Ağcaqovaq / jatoba' }],
    tags: ['hsh', 'superstrat', 'başlanğıc', 'büdcə'], sentiment: s(74, 16, 10),
    pros: ['Münasib qiymət', 'Rahat gövdə forması', 'Bakıda rəsmi satışı var'],
    cons: ['Pikapların çıxışı zəifdir', 'Tremolo kökü tam saxlamır'],
  },
  {
    id: 'gtr-jackson', category: 'guitars', title: 'Jackson JS22 Dinky', subtitle: 'HH · Qovaq gövdə · Tremolo', brand: 'Jackson',
    price: 520, city: 'Bakı', rating: 4.4, reviews: 109, reliability: 81, metric: 74, hue: 225,
    specs: [{ label: 'Pikaplar', value: 'HH (keramik)' }, { label: 'Gövdə', value: 'Qovaq (poplar)' }, { label: 'Qrif', value: 'Ağcaqovaq / amarant' }],
    tags: ['hh', 'superstrat', 'metal', 'başlanğıc'], sentiment: s(78, 14, 8),
    pros: ['Aqressiv metal səsi', 'Qrafit gücləndiricili qrif', '24 jumbo pərdə'],
    cons: ['Təmiz səs zəifdir', 'Tremolo yalnız yüngül istifadə üçündür'],
  },
];

export const ITEMS: Item[] = [...CARS, ...HOMES, ...LAPTOPS, ...GUITARS];

/** Canlı bazadan gələn elanlarla demo siyahını əvəz edir (massiv yerində dəyişir). */
export function replaceItems(next: Item[]): void {
  ITEMS.length = 0;
  for (const item of next) ITEMS.push(item);
  indexItems();
}

/** id → ITEMS-dəki yeri */
const POSITION = new Map<string, number>();
function indexItems(): void {
  POSITION.clear();
  ITEMS.forEach((item, i) => POSITION.set(item.id, i));
}
indexItems();

/** Bazadan gələn elanları yadda saxlayır: getItem() onları tapsın */
export function rememberItems(items: Item[]): void {
  for (const item of items) {
    const at = POSITION.get(item.id);
    if (at !== undefined) ITEMS[at] = item;
    else POSITION.set(item.id, ITEMS.push(item) - 1);
  }
}

export function getItem(id: string): Item | undefined {
  const at = POSITION.get(id);
  return at === undefined ? undefined : ITEMS[at];
}

/* ------------------------------------------------------------------ */
/* Nümunə sorğular, populyar axtarışlar, trendlər, rəylər               */
/* ------------------------------------------------------------------ */

export const EXAMPLE_QUERIES: string[] = [
  '30 000 AZN-dən ucuz avtomobillər',
  'Bakıda kirayə evlər',
  '1000 AZN-ə qədər elektrik gitaralar',
  'Oyun üçün noutbuk 2000 AZN-ə qədər',
  'надёжный седан до 25 000',
  'cheap laptop for students under 1200',
];

export const POPULAR_SEARCHES: { query: string; category: DataCategoryId; views: number }[] = [
  { query: 'Az yanacaq sərf edən hibrid avtomobillər', category: 'cars', views: 18420 },
  { query: 'Bakıda 1000 AZN-ə qədər kirayə mənzil', category: 'realestate', views: 15760 },
  { query: 'Oyun üçün noutbuk 2000 AZN-ə qədər', category: 'electronics', views: 12310 },
  { query: 'Başlanğıc üçün elektrik gitara', category: 'guitars', views: 4890 },
  { query: 'Yasamalda yeni tikili satılır', category: 'realestate', views: 9640 },
  { query: 'Toyota 30 000 AZN-ə qədər', category: 'cars', views: 11280 },
];

/** Son 12 ayın orta qiymət indeksi (ilk ay = 100). */
export const PRICE_TRENDS: { month: string; cars: number; realestate: number; electronics: number; guitars: number }[] = [
  { month: 'Dek', cars: 100, realestate: 100, electronics: 100, guitars: 100 },
  { month: 'Yan', cars: 101, realestate: 101, electronics: 99, guitars: 100 },
  { month: 'Fev', cars: 101, realestate: 102, electronics: 98, guitars: 101 },
  { month: 'Mar', cars: 103, realestate: 104, electronics: 98, guitars: 101 },
  { month: 'Apr', cars: 104, realestate: 105, electronics: 97, guitars: 102 },
  { month: 'May', cars: 104, realestate: 107, electronics: 96, guitars: 102 },
  { month: 'İyn', cars: 103, realestate: 108, electronics: 96, guitars: 103 },
  { month: 'İyl', cars: 102, realestate: 110, electronics: 95, guitars: 103 },
  { month: 'Avq', cars: 102, realestate: 111, electronics: 94, guitars: 104 },
  { month: 'Sen', cars: 103, realestate: 113, electronics: 95, guitars: 104 },
  { month: 'Okt', cars: 105, realestate: 114, electronics: 93, guitars: 105 },
  { month: 'Noy', cars: 106, realestate: 116, electronics: 92, guitars: 106 },
];

export const REVIEWS: Review[] = [
  { id: 'r1', itemId: 'car-prius', author: 'Elvin M.', city: 'Bakı', rating: 5, tone: 'positive', date: '12 noyabr 2026', text: 'İki ildir sürürəm, şəhərdə 4.5 litrdən çox yandırmır. Batareyanı alanda diaqnostika etdirin, mənimki 86% çıxdı.' },
  { id: 'r2', itemId: 'car-cruze', author: 'Rəşad H.', city: 'Bakı', rating: 3, tone: 'negative', date: '9 noyabr 2026', text: 'Qiyməti sərfəli idi, amma bir il ərzində termostat və turbo borusunu dəyişməli oldum. Ustanı yaxşı tanıyırsınızsa alın.' },
  { id: 'r3', itemId: 'home-nerimanov', author: 'Aysel Q.', city: 'Bakı', rating: 5, tone: 'positive', date: '7 noyabr 2026', text: 'Metroya həqiqətən 6 dəqiqədir. Ev sahibi müqaviləni notariusda bağladı, heç bir problem yaşamadıq.' },
  { id: 'r4', itemId: 'home-masazir', author: 'Tural Ə.', city: 'Bakı', rating: 3, tone: 'neutral', date: '4 noyabr 2026', text: 'Qiymət yaxşıdır, bina təzədir. Amma səhər mərkəzə getmək bir saatdan çox çəkir, bunu nəzərə alın.' },
  { id: 'r5', itemId: 'lap-air', author: 'Nigar S.', city: 'Bakı', rating: 5, tone: 'positive', date: '2 noyabr 2026', text: 'Universitetdə bütün gün şarjsız işləyir. 8 GB mənə kifayət edir, amma montajla məşğul olanlar 16 GB götürsün.' },
  { id: 'r6', itemId: 'lap-nitro', author: 'Kənan B.', city: 'Sumqayıt', rating: 4, tone: 'positive', date: '30 oktyabr 2026', text: 'Oyunlarda əla nəticə verir. Ventilyator səslidir, qulaqlıqla oynayıram. Batareyaya güvənməyin.' },
  { id: 'r7', itemId: 'gtr-pacifica', author: 'Orxan V.', city: 'Bakı', rating: 5, tone: 'positive', date: '27 oktyabr 2026', text: 'İlk gitaram idi, müəllimim də tərifləyir. Simləri dəyişəndən sonra səsi tam açıldı.' },
  { id: 'r8', itemId: 'gtr-hb', author: 'Fərid N.', city: 'Gəncə', rating: 3, tone: 'neutral', date: '24 oktyabr 2026', text: 'Bu pula pis deyil, amma pərdə ucları əli cızırdı. Ustaya 40 manat verib düzəltdirdim.' },
  { id: 'r9', itemId: 'car-corolla', author: 'Leyla K.', city: 'Bakı', rating: 5, tone: 'positive', date: '21 oktyabr 2026', text: 'Üç ildə yalnız yağ və filtr dəyişmişəm. Darıxdırıcıdır, amma heç vaxt yolda qoymur.' },
  { id: 'r10', itemId: 'lap-modern', author: 'Səbinə R.', city: 'Gəncə', rating: 2, tone: 'negative', date: '18 oktyabr 2026', text: 'Sənəd və brauzer üçün yetir. Eyni anda bir neçə proqram açanda donur, SSD də tez doldu.' },
  { id: 'r11', itemId: 'home-sebail', author: 'Murad İ.', city: 'Bakı', rating: 5, tone: 'positive', date: '15 oktyabr 2026', text: 'Mənzərə şəkillərdəkindən də gözəldir. Baha olsa da mühafizə və dayanacaq buna dəyir.' },
  { id: 'r12', itemId: 'gtr-lp', author: 'Cavid A.', city: 'Bakı', rating: 5, tone: 'positive', date: '11 oktyabr 2026', text: 'Səsi qalın və isti gəlir, məşqdə Gibson-la yan-yana çaldıq, fərq çox az idi. Ağırdır, enli kəmər alın.' },
];
