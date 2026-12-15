import type { LucideIcon } from 'lucide-react';

export type CategoryId =
  | 'cars'
  | 'realestate'
  | 'electronics'
  | 'guitars'
  | 'games'
  | 'movies'
  | 'clothing'
  | 'jobs'
  | 'restaurants'
  | 'travel';
/** Bütün kateqoriyalar elan saxlaya bilir (köhnə adla saxlanılıb). */
export type DataCategoryId = CategoryId;

export type ViewId =
  | 'home'
  | 'search'
  | 'compare'
  | 'analytics'
  | 'trends'
  | 'recommendations'
  | 'reviews'
  | 'favorites'
  | 'chat'
  | 'admin';

export interface Sentiment {
  positive: number;
  neutral: number;
  negative: number;
}

export interface Spec {
  label: string;
  value: string;
}

export interface Item {
  id: string;
  category: DataCategoryId;
  title: string;
  subtitle: string;
  brand: string;
  /** Qiymət AZN ilə. Kirayə elanlarında aylıq məbləğ. */
  price: number;
  priceUnit?: string;
  city: string;
  rating: number;
  reviews: number;
  /** AI etibarlılıq balı, 0–100 */
  reliability: number;
  /** Etibarlılıq balının səbəbləri (src/lib/reliability.ts hesablayanda) */
  reliabilityNotes?: string[];
  /** Kateqoriyaya görə əsas göstərici: yanacaq sərfi, sahə, performans və ya keyfiyyət balı */
  metric: number;
  specs: Spec[];
  tags: string[];
  sentiment: Sentiment;
  pros: string[];
  cons: string[];
  hue: number;
  deal?: 'rent' | 'sale';
  rooms?: number;
  /** Məlumatın götürüldüyü açıq mənbənin linki */
  sourceUrl?: string;
  /** Elanın şəkli (https linki); yoxdursa, kateqoriya illüstrasiyası göstərilir */
  image?: string;
  /** İstifadəçi elanında satıcının əlaqə məlumatı (telefon və s.) */
  contact?: string;
  /** İstifadəçi elanının vəziyyəti: yoxlamada / təsdiqlənib / rədd edilib */
  status?: ListingStatus;
  /** Elanı yerləşdirən istifadəçinin id-si (istifadəçi elanlarında) */
  ownerId?: string;
  /** AI uyğunluq balı (0–100); axtarış bazada aparılanda oradan gəlir */
  score?: number;
}

export type ListingStatus = 'pending' | 'approved' | 'rejected';

export interface CategoryMeta {
  id: CategoryId;
  name: string;
  description: string;
  icon: LucideIcon;
  hasData: boolean;
  metricLabel: string;
  metricUnit: string;
  lowerIsBetter: boolean;
  scatterTitle: string;
  /** Qiymətin vahidi, məsələn '/ay' (maaş), '/il' (təhsil haqqı). Boşdursa, bir dəfəlik qiymət. */
  priceUnit?: string;
  /** Formda və cədvəldə qiymət sahəsinin adı */
  priceLabel?: string;
}

export interface Filters {
  category: CategoryId | null;
  maxPrice?: number;
  minPrice?: number;
  city?: string;
  deal?: 'rent' | 'sale';
  rooms?: number;
  lowFuel?: boolean;
  /** Yalnız yaxşı reytinqi olanlar ("müsbət rəyli") */
  positive?: boolean;
  /** Yaxşılar əvvəldə ("ən yaxşı"): sıralamadır, elan gizlətmir */
  bestFirst?: boolean;
  /** Minimum reytinq (0–5) */
  minRating?: number;
  /** Minimum AI etibarlılıq balı (0–100) */
  minReliability?: number;
  cheapFirst?: boolean;
  terms: string[];
  /** Admin cədvəli: ad, marka, şəhər və ya id üzrə sərbəst mətn */
  text?: string;
}

export type SortKey = 'title' | 'price-asc' | 'price-desc' | 'rating' | 'reliability';

/** Axtarışın bir səhifəsi və bütün nəticələr üzrə saylar */
export interface SearchResult {
  items: Item[];
  total: number;
  /** Bütün nəticələr bir kateqoriyadandırsa, həmin kateqoriya */
  category: CategoryId | null;
  reviews: number;
  sentiment: Sentiment;
  minPrice: number;
  medianPrice: number;
  maxPrice: number;
}

/** Kateqoriya üzrə saylar */
export interface CategoryStats {
  count: number;
  min: number;
  median: number;
  max: number;
  avg: number;
  avgRent: number | null;
  rating: number | null;
  reliability: number | null;
  /** Şəhəri, xüsusiyyəti və ya teqi olmayan elanlar */
  incomplete: number;
  /** Elanlarda "tələbə" sözü keçir */
  student?: boolean;
}

export interface FilterChip {
  key: string;
  label: string;
}

export type QueryLang = 'az' | 'en' | 'ru';

export interface ParsedQuery {
  filters: Filters;
  lang: QueryLang;
  understood: boolean;
}

export interface ChatSource {
  label: string;
  count: number;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  items?: Item[];
  deep?: boolean;
  sources?: ChatSource[];
  /** Cavabı kim yazıb: real AI modeli, yoxsa daxili qayda əsaslı mühərrik */
  engine?: 'ai' | 'rules';
  /** AI cavabının bazadakı nömrəsi (👍/👎 üçün; yalnız bu sessiyada) */
  usageId?: number;
  /** Cavabın altında göstərilən qeyd: məs. "Gündəlik limit doldu" */
  notice?: string;
  /** "Yenidən cəhd et" düyməsi bu sualı yenidən göndərir */
  retry?: string;
  /** Saxlanmış söhbətdən gəlibsə, elanların id-ləri (elanlar yüklənəndən sonra items-ə çevrilir) */
  itemIds?: string[];
}

export interface Review {
  id: string;
  itemId: string;
  author: string;
  city: string;
  rating: number;
  tone: 'positive' | 'neutral' | 'negative';
  text: string;
  date: string;
  /** Saytda yazılmış real rəydirsə, müəllifin hesabı */
  userId?: string;
}

export interface PricePoint {
  itemId: string;
  date: string; // YYYY-MM-DD
  price: number;
}

export interface PriceAlert {
  itemId: string;
  targetPrice: number;
}

export interface SessionUser {
  id: string;
  email: string;
}
