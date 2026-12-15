import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { SubmitListingModal } from './components/SubmitListingModal';
import type { AuthMode } from './components/AuthModal';
import { Header } from './components/Header';
import { ItemDetail } from './components/ItemDetail';
import { MobileNav } from './components/MobileNav';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { getCategory, getItem } from './data/mockData';
import {
  addReview,
  LEGACY_CHAT,
  appendChat,
  chatTitle,
  clearChat,
  deleteChatConversation,
  deleteReview,
  fetchAlerts,
  fetchChats,
  fetchFavorites,
  fetchAdminStatus,
  fetchPriceHistory,
  fetchReviews,
  refreshSearchIndex,
  saveAlert,
  setFavorite,
} from './lib/api';
import type { StoredConversation, StoredMessage } from './lib/api';
import { fmtPrice } from './lib/format';
import { setLang as setUiLang, t } from './lib/i18n';
import type { Lang } from './lib/i18n';
import { OpenItemContext } from './lib/itemContext';
import { connectListings, ensureItems, isServerSearch, searchListings, understandQuery } from './lib/listingSource';
import type { PreparedQuery } from './lib/listingSource';
import { SettingsContext, applyTheme, loadSettings, saveSettings } from './lib/settings';
import type { Settings } from './lib/settings';
import { EMPTY_FILTERS, parseQuery, removeChip, toResult } from './lib/searchEngine';
import { configError, supabase } from './lib/supabase';
import type { CategoryId, ChatMessage, Filters, Item, PriceAlert, PricePoint, QueryLang, Review, SearchResult, SessionUser, ViewId } from './types';
import { AdminView } from './views/AdminView';
import { ChatView } from './views/ChatView';
import { FavoritesView } from './views/FavoritesView';
import { HomeView } from './views/HomeView';
import { InsightsView } from './views/InsightsView';
import { SearchView } from './views/SearchView';

const RECENT_KEY = 'datascope.recent';
const FAV_KEY = 'datascope.favorites';
const ALERTS_KEY = 'datascope.alerts';
const CHAT_KEY = 'datascope.chat';
const CHATS_KEY = 'datascope.chats';
const MAX_CHATS = 40;
const MAX_CHAT_MESSAGES = 80;
/** Axtarışın ilk səhifəsində yüklənən elanlar */
const RESULTS_PAGE = 30;

/** Bir söhbət (mesajları ilə) */
interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

const newChatId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

function load<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* yaddaş əlçatan deyilsə, sessiya daxilində davam edirik */
  }
}

const toStored = (m: Omit<ChatMessage, 'id'>): StoredMessage => ({
  role: m.role,
  text: m.text,
  itemIds: m.items?.map((i) => i.id) ?? m.itemIds ?? [],
  engine: m.engine,
});

const saveLocalChats = (list: Conversation[]) =>
  save(
    CHATS_KEY,
    list.map((c): StoredConversation => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, messages: c.messages.map(toStored) })),
  );

/** Qonaq üçün brauzerdəki söhbətlər; köhnə tək söhbət ("datascope.chat") da köçürülür */
function loadLocalChats(): StoredConversation[] {
  const list = load<StoredConversation[] | null>(CHATS_KEY, null);
  if (Array.isArray(list)) return list.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages));
  const old = load<StoredMessage[]>(CHAT_KEY, []);
  if (!old.length) return [];
  const first = old.find((m) => m.role === 'user');
  return [{ id: LEGACY_CHAT, title: chatTitle(first?.text ?? ''), updatedAt: Date.now(), messages: old }];
}

/** Linkdə ?compare=a,b,c varsa, açılışda müqayisəyə əlavə olunur. */
function readCompareParam(): string[] {
  try {
    const raw = new URLSearchParams(window.location.search).get('compare');
    return raw ? raw.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3) : [];
  } catch {
    return [];
  }
}

export default function App() {
  // Proqram ikonunun "AI söhbət" qısayolu /?view=chat ilə açır
  const [view, setView] = useState<ViewId>(() => (new URLSearchParams(window.location.search).get('view') === 'chat' ? 'chat' : 'home'));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  // Uşaq komponentlər bu render-də seçilmiş dildə çəkilsin
  setUiLang(settings.lang);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [city, setCity] = useState(settings.city);

  const [query, setQuery] = useState('');
  const [lang, setLang] = useState<QueryLang>('az');
  const [understood, setUnderstood] = useState(true);
  /** Axtarışda düzəldilmiş sözlər: [yazılan, düzəldilmiş] */
  const [searchFixes, setSearchFixes] = useState<[string, string][]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>(() => load<string[]>(FAV_KEY, []));
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => load<PriceAlert[]>(ALERTS_KEY, []));
  const [recent, setRecent] = useState<string[]>(() => load<string[]>(RECENT_KEY, []));
  const [chats, setChats] = useState<Conversation[]>([]);
  /** Açıq söhbət; null: yeni (hələ boş) söhbət */
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const activeChatRef = useRef<string | null>(null);
  activeChatRef.current = activeChat;
  const messages = useMemo(() => chats.find((c) => c.id === activeChat)?.messages ?? [], [chats, activeChat]);
  const chatMessageCount = chats.reduce((n, c) => n + c.messages.length, 0);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [history, setHistory] = useState<PricePoint[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  /** Admin siyahısındadır (2FA kodu yazılmasa da) */
  const [isAdmin, setIsAdmin] = useState(false);
  /** Bu sessiyada admin 2FA kodu təsdiqlənib */
  const [authOpen, setAuthOpen] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  /** Canlı baza ilə əlaqə quruldu (cədvəl boş olsa belə). */
  const [live, setLive] = useState(false);
  const [dbEmpty, setDbEmpty] = useState(false);
  /** Elanlar dəyişəndə artır və nəticələri yenidən hesablatdırır. */
  const [dataVersion, setDataVersion] = useState(0);
  /** Yaddaşa yeni elanlar yüklənəndə artır (seçilmişlər, müqayisə, söhbət) */
  const [cacheVersion, setCacheVersion] = useState(0);
  const [result, setResult] = useState<SearchResult>(() => toResult([]));
  /** Sorğu təhlil olunur və ya nəticələr yüklənir */
  const [parsing, setParsing] = useState(false);
  const [searching, setSearching] = useState(false);
  /** Ekrandakı nəticələr hansı süzgəcə aiddir */
  const loadedFor = useRef<{ filters: Filters; version: number } | null>(null);
  const searchSeq = useRef(0);
  const nextId = useRef(1);
  const toastTimer = useRef<number | undefined>(undefined);
  const pendingCompare = useRef<string[]>(readCompareParam());
  const compareRef = useRef(compareIds);
  compareRef.current = compareIds;

  const userId = user?.id ?? null;

  // Tema: "cihaza uyğun" seçilibsə, cihazın teması dəyişəndə də yenilənir
  useEffect(() => {
    applyTheme(settings.theme);
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  useEffect(() => save(RECENT_KEY, recent), [recent]);
  useEffect(() => {
    if (!userId) save(FAV_KEY, favorites);
  }, [favorites, userId]);
  useEffect(() => {
    if (!userId) save(ALERTS_KEY, alerts);
  }, [alerts, userId]);

  const compareItems = useMemo(() => compareIds.map((id) => getItem(id)).filter((i): i is Item => Boolean(i)), [compareIds, dataVersion, cacheVersion]);
  const chatMessages = useMemo(
    () => messages.map((m) => (m.itemIds ? { ...m, items: m.itemIds.map((id) => getItem(id)).filter((i): i is Item => Boolean(i)) } : m)),
    [messages, dataVersion, cacheVersion],
  );
  const reviewsByItem = useMemo(() => {
    const map = new Map<string, Review[]>();
    for (const r of reviews) map.set(r.itemId, [...(map.get(r.itemId) ?? []), r]);
    return map;
  }, [reviews]);
  const notifications = useMemo(
    () =>
      (settings.alertNotifications ? alerts : [])
        .map((a) => ({ a, item: getItem(a.itemId) }))
        .filter((x): x is { a: PriceAlert; item: Item } => Boolean(x.item) && x.item!.price <= x.a.targetPrice)
        .map(({ item }) => ({ id: item.id, text: t('“{q}” qiyməti hədəfinizə düşdü: indi {p}', { q: item.title, p: fmtPrice(item) }) })),
    [alerts, dataVersion, cacheVersion, settings.alertNotifications, settings.lang],
  );

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const navigate = useCallback((next: ViewId) => {
    setView(next);
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  // Nəticələr yalnız onları göstərən səhifədə yüklənir; elanlar yenilənəndə (dataVersion) təkrar axtarılır
  const needsResults = view === 'search' || view === 'compare';
  useEffect(() => {
    if (!needsResults || parsing) return; // sorğu təhlil olunur: nəticəni search() özü gətirir
    if (loadedFor.current?.filters === filters && loadedFor.current.version === dataVersion) return;
    let cancelled = false;
    setSearching(true);
    searchListings(filters, { limit: RESULTS_PAGE })
      .then((r) => {
        if (cancelled) return;
        loadedFor.current = { filters, version: dataVersion };
        setResult(r);
      })
      .catch(() => {
        if (cancelled) return;
        setResult(toResult([]));
        showToast(t('Axtarış alınmadı. İnternet bağlantısını yoxlayıb yenidən cəhd edin.'));
      })
      .finally(() => !cancelled && setSearching(false));
    return () => {
      cancelled = true;
      setSearching(false);
    };
  }, [needsResults, parsing, filters, dataVersion, showToast]);

  /** Nəticə siyahısını ən azı count elana qədər uzadır */
  const loadMore = async (count: number) => {
    if (result.items.length >= Math.min(count, result.total)) return;
    const { items } = await searchListings(filters, { offset: result.items.length, limit: count - result.items.length });
    if (loadedFor.current?.filters !== filters) return;
    setResult((r) => {
      const have = new Set(r.items.map((i) => i.id));
      return { ...r, items: [...r.items, ...items.filter((i) => !have.has(i.id))] };
    });
  };

  // Axtarış bazada olanda seçilmiş, müqayisə və söhbətdəki elanlar id-lərinə görə ayrıca yüklənir
  const neededIds = useMemo(
    () => [...new Set([...favorites, ...alerts.map((a) => a.itemId), ...compareIds, ...messages.flatMap((m) => m.itemIds ?? []), ...reviews.map((r) => r.itemId)])],
    [favorites, alerts, compareIds, messages, reviews],
  );
  useEffect(() => {
    let cancelled = false;
    ensureItems(neededIds)
      .then((added) => added && !cancelled && setCacheVersion((v) => v + 1))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [neededIds, dataVersion]);

  const applyPendingCompare = useCallback(async () => {
    if (pendingCompare.current.length) await ensureItems(pendingCompare.current).catch(() => undefined);
    const ids = pendingCompare.current.filter((id) => getItem(id));
    pendingCompare.current = [];
    if (ids.length) {
      setCompareIds(ids);
      navigate('compare');
    }
  }, [navigate]);

  // .env.local səhvdirsə, demo rejimdə davam edib səbəbi göstəririk
  useEffect(() => {
    if (configError) showToast(configError);
  }, [showToast]);

  /** Elanları və qiymət tarixçəsini bazadan (yenidən) yükləyir. */
  const refreshListings = useCallback(async () => {
    const count = await connectListings();
    setLive(true);
    setDbEmpty(count === 0);
    await ensureItems(compareRef.current).catch(() => undefined);
    setCompareIds((ids) => (ids.every((id) => getItem(id)) ? ids : ids.filter((id) => getItem(id))));
    setDataVersion((v) => v + 1);
    // Axtarış bazada olanda qiymət indeksi hazır gəlir (InsightsView)
    if (!isServerSearch()) fetchPriceHistory().then(setHistory);
  }, []);

  /** Admin elan dəyişəndə: əvvəlcə saylar, sonra (arxa planda) ballar və söz siyahısı yenilənir */
  const refreshAfterEdit = useCallback(async () => {
    if (isServerSearch()) await refreshSearchIndex(false).catch(() => undefined);
    await refreshListings();
    if (isServerSearch()) refreshSearchIndex(true).catch(() => undefined);
  }, [refreshListings]);

  // Canlı baza: elanlar, rəylər
  useEffect(() => {
    if (!supabase) {
      applyPendingCompare();
      return;
    }
    let cancelled = false;
    refreshListings()
      .catch(() => {
        if (!cancelled) showToast(t('Canlı bazaya qoşulmaq alınmadı, demo məlumat göstərilir'));
      })
      .finally(() => {
        if (!cancelled) applyPendingCompare();
      });
    fetchReviews()
      .then((list) => !cancelled && setReviews(list))
      .catch(() => {
        /* upgrade-v2.sql hələ işə salınmayıb: rəylər boş qalır */
      });
    return () => {
      cancelled = true;
    };
  }, [showToast, refreshListings, applyPendingCompare]);

  // Hesab: sessiyanın izlənməsi
  useEffect(() => {
    if (!supabase) return;
    const toUser = (u: { id: string; email?: string } | null | undefined) => (u ? { id: u.id, email: u.email ?? 'istifadəçi' } : null);
    supabase.auth.getSession().then(({ data }) => setUser(toUser(data.session?.user)));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(toUser(session?.user));
      // E-poçtdakı şifrə bərpası linkindən gələndə yeni şifrə formu açılır
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('recover');
        setAuthOpen(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Hesab dəyişəndə: seçilmişlər, xəbərdarlıqlar, admin statusu, söhbət tarixçəsi
  useEffect(() => {
    let cancelled = false;
    const fromStored = (list: StoredMessage[]): ChatMessage[] => list.map((m) => ({ id: nextId.current++, role: m.role, text: m.text, itemIds: m.itemIds, engine: m.engine }));
    const showChats = (list: StoredConversation[]) => {
      setChats(list.map((c) => ({ ...c, messages: fromStored(c.messages) })));
      setActiveChat(null);
    };

    if (!userId) {
      setFavorites(load<string[]>(FAV_KEY, []));
      setAlerts(load<PriceAlert[]>(ALERTS_KEY, []));
      showChats(loadLocalChats());
      setIsAdmin(false);
      return;
    }
    fetchFavorites(userId)
      .then((ids) => !cancelled && setFavorites(ids))
      .catch(() => showToast(t('Seçilmişləri yükləmək alınmadı')));
    fetchAlerts(userId)
      .then((list) => !cancelled && setAlerts(list))
      .catch(() => {
        /* upgrade-v2.sql hələ işə salınmayıb */
      });
    fetchChats(userId).then((list) => !cancelled && showChats(list));
    fetchAdminStatus().then((s) => {
      if (!cancelled) setIsAdmin(s.member);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, showToast]);

  const signOut = () => {
    if (!supabase) return;
    supabase.auth.signOut().then(() => {
      showToast(t('Hesabdan çıxdınız'));
      if (view === 'admin') navigate('home');
    });
  };

  /** Sorğunu təhlil edib nəticələri açır; fix: səhv yazılmış sözlər düzəldilsin ("mersedes" → "Mercedes") */
  const search = async (raw: string, fix = true) => {
    const seq = ++searchSeq.current;
    setQuery(raw);
    setSearchFixes([]);
    setParsing(true);
    navigate('search');
    const found = await understandQuery(raw, { fix, limit: RESULTS_PAGE, cheapFirst: settings.cheapFirst }).catch(
      (): PreparedQuery => ({ text: raw, fixes: [], parsed: parseQuery(raw, null) }),
    );
    const { text, fixes, parsed } = found;
    if (seq !== searchSeq.current) return; // bu arada başqa axtarış başlayıb
    setParsing(false);
    setSearchFixes(fixes);
    setQuery(text);
    setLang(parsed.lang);
    setUnderstood(parsed.understood);
    setFilters(parsed.filters);
    if (found.result) {
      loadedFor.current = { filters: parsed.filters, version: dataVersion };
      setResult(found.result);
    }
    if (settings.saveHistory) setRecent((list) => [text, ...list.filter((q) => q !== text)].slice(0, 6));
  };

  /** Gözləyən sorğu təhlili ləğv olunur: istifadəçi bu arada kateqoriya və ya süzgəc seçib */
  const cancelParsing = () => {
    searchSeq.current++;
    setParsing(false);
  };

  const openCategory = (id: CategoryId) => {
    cancelParsing();
    setQuery('');
    setSearchFixes([]);
    setUnderstood(true);
    setFilters({ category: id, terms: [], ...(settings.cheapFirst ? { cheapFirst: true } : {}) });
    navigate('search');
  };

  /** Tənzimləməni dəyişir və brauzerdə saxlayır. */
  const updateSettings = (patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
    if (patch.city !== undefined) setCity(patch.city);
    if (patch.saveHistory === false) setRecent([]);
  };

  const clearFavorites = () => {
    const ids = favorites;
    setFavorites([]);
    if (user) {
      Promise.all(ids.map((id) => setFavorite(user.id, id, false))).catch(() => showToast(t('Seçilmişlərin bir hissəsini silmək alınmadı')));
    }
    showToast(t('Seçilmişlər təmizləndi'));
  };

  const quick = (next: Filters, label: string) => {
    cancelParsing();
    setSearchFixes([]);
    setQuery(label);
    setLang('az');
    setUnderstood(true);
    setFilters(next);
    navigate('search');
  };

  const applyFilters = (patch: Partial<Filters>) => {
    cancelParsing();
    setFilters((f) => ({ ...f, ...patch }));
    setUnderstood(true);
    if (view !== 'search') navigate('search');
  };

  const changeCity = (name: string) => {
    setCity(name);
    updateSettings({ city: name });
    // Boş dəyər: "Hamısı" — şəhər süzgəci götürülür
    setFilters((f) => ({ ...f, city: name || undefined }));
    showToast(`${t('Şəhər süzgəci')}: ${name ? t(name) : t('Hamısı')}`);
  };

  const toggleFavorite = (id: string) => {
    const on = !favorites.includes(id);
    const apply = (add: boolean) => setFavorites((list) => (add ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id)));
    apply(on);
    if (user) {
      setFavorite(user.id, id, on).catch(() => {
        apply(!on);
        showToast(t('Seçilmişləri saxlamaq alınmadı'));
      });
    }
  };

  const toggleCompare = (id: string) => {
    if (!compareIds.includes(id) && compareIds.length >= 3) {
      showToast(t('Eyni anda ən çox 3 variant müqayisə olunur'));
      return;
    }
    setCompareIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  };

  const setAlert = (itemId: string, targetPrice: number | null) => {
    const before = alerts;
    setAlerts((list) => (targetPrice === null ? list.filter((a) => a.itemId !== itemId) : [...list.filter((a) => a.itemId !== itemId), { itemId, targetPrice }]));
    showToast(targetPrice === null ? t('Xəbərdarlıq silindi') : t('Xəbərdarlıq quruldu'));
    if (user) {
      saveAlert(user.id, { itemId, targetPrice } as PriceAlert | { itemId: string; targetPrice: null }).catch((err) => {
        setAlerts(before);
        showToast(err instanceof Error ? err.message : t('Xəbərdarlığı saxlamaq alınmadı'));
      });
    }
  };

  const appendMessage = (msg: Omit<ChatMessage, 'id'>) => {
    const id = nextId.current++;
    // Boş (yeni) söhbətdə ilk mesaj yeni söhbət yaradır
    let chatId = activeChatRef.current;
    if (!chatId) {
      chatId = newChatId();
      activeChatRef.current = chatId;
      setActiveChat(chatId);
    }
    const target = chatId;
    setChats((list) => {
      const now = Date.now();
      const existing = list.find((c) => c.id === target);
      const updated: Conversation = existing
        ? { ...existing, updatedAt: now, messages: [...existing.messages, { ...msg, id }].slice(-MAX_CHAT_MESSAGES) }
        : { id: target, title: chatTitle(msg.role === 'user' ? msg.text : ''), updatedAt: now, messages: [{ ...msg, id }] };
      const next = [updated, ...list.filter((c) => c.id !== target)].slice(0, MAX_CHATS);
      if (!userId) saveLocalChats(next);
      return next;
    });
    if (userId) appendChat(userId, target, toStored(msg)).catch(() => undefined);
  };

  const newChat = () => setActiveChat(null);

  const deleteConversation = (chatId: string) => {
    setChats((list) => {
      const next = list.filter((c) => c.id !== chatId);
      if (!userId) saveLocalChats(next);
      return next;
    });
    if (activeChatRef.current === chatId) setActiveChat(null);
    if (userId) deleteChatConversation(userId, chatId).catch(() => undefined);
  };

  const clearMessages = () => {
    setChats([]);
    setActiveChat(null);
    if (userId) clearChat(userId).catch(() => undefined);
    else {
      save(CHATS_KEY, []);
      save(CHAT_KEY, []);
    }
  };

  const activeCategory = getCategory(filters.category)?.id ?? null;
  const openItem = openId ? getItem(openId) : undefined;

  // Telefonda "geri" düyməsi saytdan çıxarmasın, yalnız açıq elanı bağlasın
  const detailOpen = Boolean(openItem);
  useEffect(() => {
    if (!detailOpen) return;
    const onBack = () => setOpenId(null);
    window.history.pushState({ detail: true }, '');
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('popstate', onBack);
      if ((window.history.state as { detail?: boolean } | null)?.detail) window.history.back();
    };
  }, [detailOpen]);

  return (
    <SettingsContext.Provider value={settings}>
    <OpenItemContext.Provider value={setOpenId}>
      <div className="flex min-h-screen">
        <Sidebar
          view={view}
          activeCategory={activeCategory}
          compareCount={compareIds.length}
          favoritesCount={favorites.length}
          isAdmin={isAdmin}
          userEmail={user?.email ?? null}
          live={live}
          open={sidebarOpen}
          onSignIn={() => setAuthOpen(true)}
          onClose={() => setSidebarOpen(false)}
          onNavigate={navigate}
          onCategory={openCategory}
          onSettings={() => setSettingsOpen(true)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            query={query}
            country={settings.country}
            city={city}
            lang={settings.lang}
            onLang={(next: Lang) => updateSettings({ lang: next })}
            filters={filters}
            userEmail={user?.email ?? null}
            isAdmin={isAdmin}
            notifications={notifications}
            onOpenNotification={setOpenId}
            onAdmin={() => navigate('admin')}
            onPostListing={() => {
              if (!live) showToast('Elan yerləşdirmək yalnız canlı baza qoşulanda mümkündür');
              else if (!user) {
                showToast('Elan yerləşdirmək üçün əvvəlcə daxil olun');
                setAuthOpen(true);
              } else setPostOpen(true);
            }}
            onSignIn={() => setAuthOpen(true)}
            onSignOut={signOut}
            onMenu={() => setSidebarOpen(true)}
            onCity={changeCity}
            onSearch={search}
            dataVersion={dataVersion}
            onApplyFilters={applyFilters}
            onToast={showToast}
          />

          <main className="flex-1 px-4 pb-24 pt-5 sm:px-6 sm:pt-6 lg:pb-6">
            {view === 'home' && (
              <HomeView
                city={city}
                recent={recent}
                onSearch={search}
                onCategory={openCategory}
                onNavigate={navigate}
                onQuick={quick}
                onRemoveRecent={(q) => setRecent((list) => list.filter((x) => x !== q))}
                onClearRecent={() => setRecent([])}
              />
            )}
            {view === 'search' && (
              <SearchView
                query={query}
                lang={lang}
                understood={understood}
                fixes={searchFixes}
                onSearchOriginal={(text) => search(text, false)}
                filters={filters}
                result={result}
                loading={parsing || searching}
                onLoadMore={loadMore}
                compareItems={compareItems}
                compareIds={compareIds}
                favorites={favorites}
                onRemoveChip={(key) => setFilters((f) => removeChip(f, key))}
                onResetFilters={() => {
                  setFilters(EMPTY_FILTERS);
                  setQuery('');
                }}
                onToggleFavorite={toggleFavorite}
                onToggleCompare={toggleCompare}
                onNavigate={navigate}
              />
            )}
            {view === 'chat' && (
              <ChatView
                messages={chatMessages}
                category={activeCategory}
                favorites={favorites}
                compareIds={compareIds}
                signedIn={Boolean(user)}
                chats={chats.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, count: c.messages.length }))}
                activeChat={activeChat}
                onSelectChat={setActiveChat}
                onNewChat={newChat}
                onDeleteChat={deleteConversation}
                onClearChats={clearMessages}
                onAppend={appendMessage}
                onToggleFavorite={toggleFavorite}
                onToggleCompare={toggleCompare}
                onToast={showToast}
              />
            )}
            {view === 'favorites' && (
              <FavoritesView
                favorites={favorites}
                compareIds={compareIds}
                alerts={alerts}
                signedIn={Boolean(user)}
                onToggleFavorite={toggleFavorite}
                onToggleCompare={toggleCompare}
                onNavigate={navigate}
                onSignIn={() => setAuthOpen(true)}
              />
            )}
            {view === 'admin' && (
              <AdminView
                isAdmin={isAdmin}
                live={live}
                dbEmpty={dbEmpty}
                signedIn={Boolean(user)}
                reviews={reviews}
                dataVersion={dataVersion}
                onChanged={refreshAfterEdit}
                onReviewDeleted={(id) => setReviews((list) => list.filter((r) => r.id !== id))}
                onSignIn={() => setAuthOpen(true)}
                onToast={showToast}
              />
            )}
            {view !== 'home' && view !== 'search' && view !== 'chat' && view !== 'favorites' && view !== 'admin' && (
              <InsightsView
                mode={view}
                live={live}
                reviews={reviews}
                history={history}
                compareItems={compareItems}
                results={result.items}
                dataVersion={dataVersion}
                favorites={favorites}
                compareIds={compareIds}
                onToggleFavorite={toggleFavorite}
                onToggleCompare={toggleCompare}
                onClearCompare={() => setCompareIds([])}
                onSearch={search}
                onCategory={openCategory}
                onToast={showToast}
              />
            )}
          </main>
        </div>

        <MobileNav view={view} favoritesCount={favorites.length} onNavigate={navigate} onMenu={() => setSidebarOpen(true)} />

        {openItem && (
          <ItemDetail
            item={openItem}
            reviews={reviewsByItem.get(openItem.id) ?? []}
            user={user}
            live={live}
            favorite={favorites.includes(openItem.id)}
            compared={compareIds.includes(openItem.id)}
            compareFull={compareIds.length >= 3}
            alert={alerts.find((a) => a.itemId === openItem.id) ?? null}
            onClose={() => setOpenId(null)}
            onSignIn={() => {
              setOpenId(null);
              setAuthOpen(true);
            }}
            onToggleFavorite={toggleFavorite}
            onToggleCompare={toggleCompare}
            onSetAlert={setAlert}
            onAddReview={async (input) => {
              if (!user) return;
              const created = await addReview({ ...input, itemId: openItem.id, userId: user.id });
              setReviews((list) => [created, ...list]);
              showToast(t('Rəyiniz əlavə olundu'));
            }}
            onDeleteReview={async (r) => {
              try {
                await deleteReview(r.id);
                setReviews((list) => list.filter((x) => x.id !== r.id));
                showToast(t('Rəy silindi'));
              } catch (err) {
                showToast(err instanceof Error ? err.message : t('Silmək alınmadı'));
              }
            }}
          />
        )}

        {postOpen && user && (
          <SubmitListingModal user={user} onClose={() => setPostOpen(false)} onToast={showToast} onChanged={refreshListings} />
        )}
        {authOpen && (
          <AuthModal
            initialMode={authMode}
            onClose={() => {
              setAuthOpen(false);
              setAuthMode('signin');
            }}
            onToast={showToast}
          />
        )}
        {settingsOpen && (
          <SettingsModal
            settings={settings}
            userEmail={user?.email ?? null}
            counts={{ recent: recent.length, chat: chatMessageCount, favorites: favorites.length }}
            onChange={updateSettings}
            onClearRecent={() => {
              setRecent([]);
              showToast(t('Axtarış tarixçəsi təmizləndi'));
            }}
            onClearChat={() => {
              clearMessages();
              showToast(t('AI söhbət tarixçəsi təmizləndi'));
            }}
            onClearFavorites={clearFavorites}
            onSignIn={() => setAuthOpen(true)}
            onSignOut={signOut}
            onClose={() => setSettingsOpen(false)}
            onToast={showToast}
          />
        )}

        {toast && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-[60] w-max max-w-[90vw] -translate-x-1/2 animate-rise rounded-xl border border-line bg-panel px-4 py-2.5 text-sm text-slate-100 shadow-2xl lg:bottom-5"
          >
            {toast}
          </div>
        )}
      </div>
    </OpenItemContext.Provider>
    </SettingsContext.Provider>
  );
}
