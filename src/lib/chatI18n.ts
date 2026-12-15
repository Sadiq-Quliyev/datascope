import type { CategoryId, QueryLang } from '../types';

/**
 * AI söhbətin daxili mühərrikinin cavab mətnləri: Azərbaycan, ingilis və rus dillərində.
 * Elanların özü (başlıq, üstünlüklər) bazadakı dildə qalır.
 */

const CATEGORY_NAMES: Record<QueryLang, Record<CategoryId, string>> = {
  az: {
    cars: 'Avtomobillər', realestate: 'Evlər və daşınmaz əmlak', games: 'Video oyunlar', movies: 'Filmlər və əyləncə', clothing: 'Geyim',
    electronics: 'Elektronika və texnologiya', jobs: 'İş elanları', restaurants: 'Restoranlar', travel: 'Muzeylər və tarixi yerlər', guitars: 'Musiqi alətləri',
  },
  en: {
    cars: 'Cars', realestate: 'Real estate', games: 'Video games', movies: 'Movies and entertainment', clothing: 'Clothing',
    electronics: 'Electronics', jobs: 'Jobs', restaurants: 'Restaurants', travel: 'Museums & historic sites', guitars: 'Musical instruments',
  },
  ru: {
    cars: 'Автомобили', realestate: 'Недвижимость', games: 'Видеоигры', movies: 'Кино и развлечения', clothing: 'Одежда',
    electronics: 'Электроника', jobs: 'Вакансии', restaurants: 'Рестораны', travel: 'Музеи и исторические места', guitars: 'Музыкальные инструменты',
  },
};

const METRIC_LABELS: Record<QueryLang, Partial<Record<CategoryId, string>>> = {
  az: {
    cars: 'Yanacaq sərfi', realestate: 'Sahə', games: 'Metacritic balı', movies: 'Müddət', clothing: 'Endirim',
    electronics: 'Performans balı', jobs: 'İşçi sayı', restaurants: 'Reytinq', travel: 'Müddət', guitars: 'Keyfiyyət balı',
  },
  en: {
    cars: 'Fuel consumption', realestate: 'Area', games: 'Metacritic score', movies: 'Duration', clothing: 'Discount',
    electronics: 'Performance score', jobs: 'Employees', restaurants: 'Rating', travel: 'Duration', guitars: 'Quality score',
  },
  ru: {
    cars: 'Расход топлива', realestate: 'Площадь', games: 'Оценка Metacritic', movies: 'Длительность', clothing: 'Скидка',
    electronics: 'Производительность', jobs: 'Сотрудники', restaurants: 'Рейтинг', travel: 'Длительность', guitars: 'Оценка качества',
  },
};

export interface ChatTexts {
  /** Səhv yazılmış sözlərin düzəldilməsi barədə qeyd */
  corrected: (fixes: [string, string][]) => string;
  /** Qiymət vahidi: "/ay" → "/mo", "/nəfər" → "/person" */
  unit: (u?: string) => string;
  categoryName: (id: CategoryId) => string;
  metricLabel: (id: CategoryId) => string;
  hello: string;
  how: string;
  thanks: string;
  bye: string;
  who: string;
  emptyCategory: (name: string, filled: string[]) => string;
  missing: (what: string, category?: { name: string; count: number }) => string;
  notUnderstood: string;
  noneFound: string;
  reliableTop: (title: string, score: number, reviews: number) => string;
  reliableNoData: string;
  behind: (title: string, points: number) => string;
  topPro: (title: string) => string;
  cheapest: (title: string, price: string) => string;
  caution: string;
  compare: (a: string, b: string, diff: string, rel?: [number, number]) => string;
  compareOnlyOne: (title: string) => string;
  metricLead: (label: string, title: string, value: string) => string;
  reviewStats: (positive: number, negative: number) => string;
  noReviews: string;
  mostPraised: (title: string) => string;
  mostComplaint: string;
  best: (title: string, price: string, budget?: string) => string;
  reason: string;
  consider: string;
  count: (total: number, shown: number) => string;
  rating: (value: string) => string;
  noReviewsYet: string;
  reliability: (score: number) => string;
  sourceListings: (scope: string) => string;
  sourceReviews: string;
  sourceSpecs: string;
  allCategories: string;
  deep: (listings: number, reviews: number, median: string, min: string, max: string) => string;
}

const AZ_CAPS =
  'Sizə elan axtarmaqda, qiymətləri və rəyləri müqayisə etməkdə kömək edirəm. Məsələn soruşa bilərsiniz: “30 000 manata qədər etibarlı avtomobil”, “Bakıda 2 otaqlı kirayə mənzil” və ya “oyun üçün noutbuk 2000 AZN-ə qədər”.';
const EN_CAPS =
  'I help you find listings and compare prices and reviews. For example, ask: “reliable car under 30 000 AZN”, “2-room apartment for rent in Baku” or “gaming laptop under 2000 AZN”.';
const RU_CAPS =
  'Я помогаю искать объявления и сравнивать цены и отзывы. Например, спросите: «надёжный автомобиль до 30 000 AZN», «2-комнатная квартира в аренду в Баку» или «игровой ноутбук до 2000 AZN».';

export const CHAT_TEXTS: Record<QueryLang, ChatTexts> = {
  az: {
    corrected: (f) => `${f.map(([a, b]) => `“${a}” sözünü “${b}”`).join(', ')} kimi başa düşdüm.`,
    unit: (u) => (u === '/ay' ? '/ay' : u === '/nəfər' ? '/nəfər' : (u ?? '')),
    categoryName: (id) => CATEGORY_NAMES.az[id],
    metricLabel: (id) => METRIC_LABELS.az[id] ?? 'Göstərici',
    hello: `Salam! 👋 Mən DataScope AI köməkçisiyəm. ${AZ_CAPS} Nə axtarırsınız?`,
    how: 'Yaxşıyam, sağ olun! 😊 Sizə necə kömək edə bilərəm? Hansı elanı axtarırsınız?',
    thanks: 'Dəyməz! Başqa sualınız olsa, yazın. 🙂',
    bye: 'Sağ olun, uğurlar! Yenə gözləyirik. 👋',
    who: `Mən DataScope AI-yam. ${AZ_CAPS}`,
    emptyCategory: (name, filled) => `“${name}” kateqoriyasında hələ elan yoxdur. Hazırda bu kateqoriyalar üzrə soruşa bilərsiniz: ${filled.join(', ')}.`,
    missing: (what, c) =>
      `Təəssüf ki, ${what} üzrə elan yoxdur.` +
      (c ? ` “${c.name}” kateqoriyasında isə ${c.count} elan var, onlara baxmaq üçün sadəcə “${c.name.toLowerCase()}” yazın.` : '') +
      ' Başqa sözlə yazmağı və ya yazılışı yoxlamağı sınayın.',
    notUnderstood: 'Sorğunu tam anlamadım. Kateqoriya və büdcəni yazın, məsələn: “1000 manata qədər ən yaxşı gitara” və ya “Bakıda 2 otaqlı kirayə mənzil”.',
    noneFound: 'Belə elan yoxdur: bu şərtlərə uyğun heç nə tapılmadı. Büdcəni artırmağı və ya şəhər süzgəcini çıxarmağı yoxlayın.',
    reliableTop: (t, s, r) => `Etibarlılığa görə birinci yer: ${t} (${s}/100, ${r} rəy əsasında).`,
    reliableNoData: 'Bu elanlar üçün etibarlılıq balı hələ hesablanmayıb, ona görə ümumi uyğunluğa görə sıralanıb.',
    behind: (t, p) => `${t} ${p} bal geridədir.`,
    topPro: (t) => `${t} üçün ən çox qeyd olunan üstünlük: `,
    cheapest: (t, p) => `Ən ucuz seçim: ${t}, ${p}.`,
    caution: 'Diqqət: ',
    compare: (a, b, d, rel) => `${a} və ${b} müqayisəsi: qiymət fərqi ${d}` + (rel ? `, etibarlılıq ${rel[0]} və ${rel[1]} bal.` : '.'),
    compareOnlyOne: (t) => `Müqayisə üçün yalnız bir uyğun variant var: ${t}.`,
    metricLead: (l, t, v) => `${l} üzrə ${t} öndədir (${v}). Tam cədvəl sağ paneldədir.`,
    reviewStats: (p, n) => `İlk üç variant üzrə rəylərin ${p}%-i müsbət, ${n}%-i mənfidir.`,
    noReviews: 'Bu variantlar üçün hələ rəy toplanmayıb.',
    mostPraised: (t) => `${t} haqqında ən çox təriflənən: `,
    mostComplaint: 'Ən çox şikayət: ',
    best: (t, p, b) => `${b ? `${b} büdcə daxilində ən yaxşı seçim` : 'Ən yaxşı seçim'}: ${t} (${p}).`,
    reason: 'Səbəb: ',
    consider: 'Nəzərə alın: ',
    count: (n, k) => `Uyğun gələn ${n} elandan ilk ${k}:`,
    rating: (v) => `, reytinq ${v}`,
    noReviewsYet: ', hələ rəy yoxdur',
    reliability: (s) => `, AI etibarlılıq balı ${s}/100`,
    sourceListings: (s) => `Elan bazası (${s})`,
    sourceReviews: 'İstifadəçi rəyləri',
    sourceSpecs: 'Texniki göstəricilər',
    allCategories: 'Bütün kateqoriyalar',
    deep: (n, r, med, min, max) => `Dərin araşdırma: ${n} elan və ${r} rəy təhlil olundu. Median qiymət ${med}, aralıq ${min} – ${max}.`,
  },
  en: {
    corrected: (f) => `I read ${f.map(([a, b]) => `“${a}” as “${b}”`).join(', ')}.`,
    unit: (u) => (u === '/ay' ? '/mo' : u === '/nəfər' ? '/person' : (u ?? '')),
    categoryName: (id) => CATEGORY_NAMES.en[id],
    metricLabel: (id) => METRIC_LABELS.en[id] ?? 'Metric',
    hello: `Hi! 👋 I'm the DataScope AI assistant. ${EN_CAPS} What are you looking for?`,
    how: "I'm doing well, thanks! 😊 How can I help you? What are you looking for?",
    thanks: "You're welcome! Write if you have another question. 🙂",
    bye: 'Thanks, good luck! Come back anytime. 👋',
    who: `I'm DataScope AI. ${EN_CAPS}`,
    emptyCategory: (name, filled) => `There are no listings in “${name}” yet. Right now you can ask about: ${filled.join(', ')}.`,
    missing: (what, c) =>
      `Sorry, there are no listings for ${what}.` +
      (c ? ` There are ${c.count} listings in “${c.name}”: just type “${c.name.toLowerCase()}” to see them.` : '') +
      ' Try other words or check the spelling.',
    notUnderstood: "I didn't quite understand. Tell me the category and budget, for example: “best guitar under 1000 AZN” or “2-room apartment for rent in Baku”.",
    noneFound: 'No such listings: nothing matches these conditions. Try a higher budget or remove the city filter.',
    reliableTop: (t, s, r) => `Most reliable: ${t} (${s}/100, based on ${r} reviews).`,
    reliableNoData: "Reliability scores haven't been calculated for these listings yet, so they are ranked by overall match.",
    behind: (t, p) => `${t} is ${p} points behind.`,
    topPro: (t) => `Most mentioned advantage of ${t}: `,
    cheapest: (t, p) => `Cheapest option: ${t}, ${p}.`,
    caution: 'Note: ',
    compare: (a, b, d, rel) => `${a} vs ${b}: price difference ${d}` + (rel ? `, reliability ${rel[0]} vs ${rel[1]} points.` : '.'),
    compareOnlyOne: (t) => `There is only one matching option to compare: ${t}.`,
    metricLead: (l, t, v) => `${t} leads on ${l.toLowerCase()} (${v}). The full table is in the right panel.`,
    reviewStats: (p, n) => `For the top three options, ${p}% of reviews are positive and ${n}% negative.`,
    noReviews: 'No reviews have been collected for these options yet.',
    mostPraised: (t) => `Most praised about ${t}: `,
    mostComplaint: 'Most common complaint: ',
    best: (t, p, b) => `${b ? `Best option within ${b}` : 'Best option'}: ${t} (${p}).`,
    reason: 'Why: ',
    consider: 'Keep in mind: ',
    count: (n, k) => `Top ${k} of ${n} matching listings:`,
    rating: (v) => `, rating ${v}`,
    noReviewsYet: ', no reviews yet',
    reliability: (s) => `, AI reliability ${s}/100`,
    sourceListings: (s) => `Listings (${s})`,
    sourceReviews: 'User reviews',
    sourceSpecs: 'Specifications',
    allCategories: 'All categories',
    deep: (n, r, med, min, max) => `Deep research: analysed ${n} listings and ${r} reviews. Median price ${med}, range ${min} – ${max}.`,
  },
  ru: {
    corrected: (f) => `Я понял ${f.map(([a, b]) => `«${a}» как «${b}»`).join(', ')}.`,
    unit: (u) => (u === '/ay' ? '/мес' : u === '/nəfər' ? '/чел.' : (u ?? '')),
    categoryName: (id) => CATEGORY_NAMES.ru[id],
    metricLabel: (id) => METRIC_LABELS.ru[id] ?? 'Показатель',
    hello: `Здравствуйте! 👋 Я помощник DataScope AI. ${RU_CAPS} Что вы ищете?`,
    how: 'Всё хорошо, спасибо! 😊 Чем могу помочь? Что вы ищете?',
    thanks: 'Пожалуйста! Если будут ещё вопросы, пишите. 🙂',
    bye: 'Спасибо, удачи! Будем рады видеть снова. 👋',
    who: `Я DataScope AI. ${RU_CAPS}`,
    emptyCategory: (name, filled) => `В категории «${name}» пока нет объявлений. Сейчас можно спросить про: ${filled.join(', ')}.`,
    missing: (what, c) =>
      `К сожалению, объявлений по запросу ${what} нет.` +
      (c ? ` В категории «${c.name}» есть ${c.count} объявлений: просто напишите «${c.name.toLowerCase()}».` : '') +
      ' Попробуйте другие слова или проверьте написание.',
    notUnderstood: 'Я не совсем понял запрос. Укажите категорию и бюджет, например: «лучшая гитара до 1000 манат» или «2-комнатная квартира в аренду в Баку».',
    noneFound: 'Таких объявлений нет: под эти условия ничего не подходит. Попробуйте увеличить бюджет или убрать фильтр по городу.',
    reliableTop: (t, s, r) => `Самый надёжный: ${t} (${s}/100, на основе ${r} отзывов).`,
    reliableNoData: 'Для этих объявлений оценка надёжности ещё не рассчитана, поэтому они отсортированы по общему соответствию.',
    behind: (t, p) => `${t} отстаёт на ${p} баллов.`,
    topPro: (t) => `Главное достоинство ${t}: `,
    cheapest: (t, p) => `Самый дешёвый вариант: ${t}, ${p}.`,
    caution: 'Обратите внимание: ',
    compare: (a, b, d, rel) => `${a} и ${b}: разница в цене ${d}` + (rel ? `, надёжность ${rel[0]} и ${rel[1]} баллов.` : '.'),
    compareOnlyOne: (t) => `Для сравнения подходит только один вариант: ${t}.`,
    metricLead: (l, t, v) => `По показателю «${l}» лидирует ${t} (${v}). Полная таблица в правой панели.`,
    reviewStats: (p, n) => `По трём лучшим вариантам ${p}% отзывов положительные, ${n}% отрицательные.`,
    noReviews: 'По этим вариантам отзывов пока нет.',
    mostPraised: (t) => `Чаще всего хвалят в ${t}: `,
    mostComplaint: 'Частая жалоба: ',
    best: (t, p, b) => `${b ? `Лучший вариант в пределах ${b}` : 'Лучший вариант'}: ${t} (${p}).`,
    reason: 'Почему: ',
    consider: 'Учтите: ',
    count: (n, k) => `Первые ${k} из ${n} подходящих объявлений:`,
    rating: (v) => `, рейтинг ${v}`,
    noReviewsYet: ', отзывов пока нет',
    reliability: (s) => `, надёжность по оценке AI ${s}/100`,
    sourceListings: (s) => `База объявлений (${s})`,
    sourceReviews: 'Отзывы пользователей',
    sourceSpecs: 'Технические характеристики',
    allCategories: 'Все категории',
    deep: (n, r, med, min, max) => `Глубокий анализ: изучено ${n} объявлений и ${r} отзывов. Медианная цена ${med}, диапазон ${min} – ${max}.`,
  },
};

const EN_WORDS = new Set([
  'hello', 'hi', 'hey', 'thanks', 'thank', 'what', 'how', 'who', 'which', 'is', 'are', 'the', 'a', 'an', 'i', 'me', 'my', 'you', 'your',
  'best', 'cheap', 'cheapest', 'under', 'below', 'for', 'with', 'find', 'show', 'need', 'want', 'looking', 'buy', 'rent', 'car', 'cars',
  'laptop', 'laptops', 'house', 'apartment', 'flat', 'guitar', 'guitars', 'compare', 'reviews', 'review', 'reliable', 'good', 'price',
  'can', 'do', 'please', 'in', 'of', 'to', 'and', 'these', 'those', 'them', 'any', 'some', 'room', 'rooms', 'bedroom', 'job', 'jobs',
  'restaurant', 'restaurants', 'hotel', 'travel', 'movie', 'movies', 'game', 'games', 'clothes', 'phone', 'phones', 'more', 'less', 'than',
  'bye', 'goodbye', 'morning', 'evening', 'about', 'tell', 'up', 'to', 'student', 'students', 'gaming', 'cheaper', 'better', 'most',
]);
const AZ_HINT = /^(salam|slm|ucuz|qeder|qədər|ucun|üçün|en|ən|yaxsi|yaxşı|masin|maşın|ev|kiraye|kirayə|manat|sag|sağ|ol|necesen|nəçəsən|necəsən|var|yox|nedir|nədir|hansi|hansı|mene|mənə|tap|goster|göstər|sen|sən|kim|bu|bunlar|bunlardan)$/i;

/** Sualın dili: kiril → rus; Azərbaycan hərfləri və ya sözləri → az; ingilis sözləri → en; bilinmirsə əvvəlki dil (yoxdursa az). */
export function chatLang(question: string, previous: QueryLang = 'az'): QueryLang {
  if (/[а-яё]/i.test(question)) return 'ru';
  if (/[əığşçöü]/i.test(question)) return 'az';
  const words = question.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w && !/^\d+$/.test(w));
  if (!words.length) return previous;
  if (words.some((w) => AZ_HINT.test(w))) return 'az';
  const en = words.filter((w) => EN_WORDS.has(w)).length;
  if (en > 0) return 'en';
  return previous;
}
