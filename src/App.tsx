import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { COUNTRIES, getCategory, getItem, replaceItems } from './data/mockData';
import { fetchFavorites, fetchListings, setFavorite } from './lib/api';
import { EMPTY_FILTERS, parseQuery, rebuildIndex, removeChip, runSearch } from './lib/searchEngine';
import { supabase } from './lib/supabase';
import type { CategoryId, ChatMessage, Filters, Item, QueryLang, ViewId } from './types';
import { ChatView } from './views/ChatView';
import { HomeView } from './views/HomeView';
import { InsightsView } from './views/InsightsView';
import { SearchView } from './views/SearchView';

const RECENT_KEY = 'datascope.recent';
const FAV_KEY = 'datascope.favorites';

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

export default function App() {
  const [view, setView] = useState<ViewId>('home');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [country, setCountry] = useState(COUNTRIES[0].name);
  const [city, setCity] = useState(COUNTRIES[0].cities[0]);

  const [query, setQuery] = useState('');
  const [lang, setLang] = useState<QueryLang>('az');
  const [understood, setUnderstood] = useState(true);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>(() => load<string[]>(FAV_KEY, []));
  const [recent, setRecent] = useState<string[]>(() => load<string[]>(RECENT_KEY, []));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  /** Canlı bazadan elanlar yüklənəndə artır və nəticələri yenidən hesablatdırır. */
  const [dataVersion, setDataVersion] = useState(0);
  const nextId = useRef(1);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => save(RECENT_KEY, recent), [recent]);
  useEffect(() => {
    if (!user) save(FAV_KEY, favorites);
  }, [favorites, user]);

  const results = useMemo(() => runSearch(filters), [filters, dataVersion]);
  const compareItems = useMemo(
    () => compareIds.map((id) => getItem(id)).filter((i): i is Item => Boolean(i)),
      [compareIds, dataVersion],
  );

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Canlı baza: elanlar
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    fetchListings()
      .then((items) => {
        if (cancelled || items.length === 0) return;
        replaceItems(items);
        rebuildIndex();
        setCompareIds([]);
        setDataVersion((v) => v + 1);
      })
      .catch(() => showToast('Canlı bazaya qoşulmaq alınmadı, demo məlumat göstərilir'));
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Hesab: sessiyanın izlənməsi
  useEffect(() => {
    if (!supabase) return;
    const toUser = (u: { id: string; email?: string } | null | undefined) => (u ? { id: u.id, email: u.email ?? 'istifadəçi' } : null);
    supabase.auth.getSession().then(({ data }) => setUser(toUser(data.session?.user)));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => setUser(toUser(session?.user)));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Hesab: seçilmişlərin yüklənməsi
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setFavorites(load<string[]>(FAV_KEY, []));
      return;
    }
    let cancelled = false;
    fetchFavorites(userId)
      .then((ids) => {
        if (!cancelled) setFavorites(ids);
      })
      .catch(() => showToast('Seçilmişləri yükləmək alınmadı'));
    return () => {
      cancelled = true;
    };
  }, [userId, showToast]);

  const signOut = () => {
    if (!supabase) return;
    supabase.auth.signOut().then(() => showToast('Hesabdan çıxdınız'));
  };

  const navigate = (next: ViewId) => {
    setView(next);
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  };

  const search = (text: string) => {
    const parsed = parseQuery(text, null);
    setQuery(text);
    setLang(parsed.lang);
    setUnderstood(parsed.understood);
    setFilters(parsed.filters);
    setRecent((list) => [text, ...list.filter((q) => q !== text)].slice(0, 6));
    navigate('search');
  };

  const openCategory = (id: CategoryId) => {
    setQuery('');
    setUnderstood(true);
    setFilters({ category: id, terms: [] });
    navigate('search');
  };

  const quick = (next: Filters, label: string) => {
    setQuery(label);
    setLang('az');
    setUnderstood(true);
    setFilters(next);
    navigate('search');
  };

  const applyFilters = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setUnderstood(true);
    if (view !== 'search') navigate('search');
  };

  const changeCountry = (name: string) => {
    const first = COUNTRIES.find((c) => c.name === name)?.cities[0] ?? city;
    setCountry(name);
    setCity(first);
    setFilters((f) => ({ ...f, city: first }));
  };

  const changeCity = (name: string) => {
    setCity(name);
    setFilters((f) => ({ ...f, city: name }));
    showToast(`Şəhər süzgəci: ${name}`);
  };

  const toggleFavorite = (id: string) => {
    const on = !favorites.includes(id);
    const apply = (add: boolean) => setFavorites((list) => (add ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id)));
    apply(on);
    if (user) {
      setFavorite(user.id, id, on).catch(() => {
        apply(!on);
        showToast('Seçilmişləri saxlamaq alınmadı');
      });
    }
  };

  const toggleCompare = (id: string) => {
    if (!compareIds.includes(id) && compareIds.length >= 3) {
      showToast('Eyni anda ən çox 3 variant müqayisə olunur');
      return;
    }
    setCompareIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  };

  const appendMessage = (msg: Omit<ChatMessage, 'id'>) => {
    const id = nextId.current++;
    setMessages((list) => [...list, { ...msg, id }]);
  };

  const activeCategory = getCategory(filters.category)?.id ?? null;

  return (
    <div className="flex min-h-screen">
      <Sidebar
        view={view}
        activeCategory={activeCategory}
        compareCount={compareIds.length}
        userEmail={user?.email ?? null}
        live={dataVersion > 0}
        open={sidebarOpen}
        onSignIn={() => setAuthOpen(true)}
        onClose={() => setSidebarOpen(false)}
        onNavigate={navigate}
        onCategory={openCategory}
        onToast={showToast}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          query={query}
          country={country}
          city={city}
          filters={filters}
          userEmail={user?.email ?? null}
          onSignIn={() => setAuthOpen(true)}
          onSignOut={signOut}
          onMenu={() => setSidebarOpen(true)}
          onCountry={changeCountry}
          onCity={changeCity}
          onSearch={search}
          onApplyFilters={applyFilters}
          onToast={showToast}
        />

        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">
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
              filters={filters}
              results={results}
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
              messages={messages}
              category={activeCategory}
              favorites={favorites}
              compareIds={compareIds}
              onAppend={appendMessage}
              onClear={() => setMessages([])}
              onToggleFavorite={toggleFavorite}
              onToggleCompare={toggleCompare}
            />
          )}
          {view !== 'home' && view !== 'search' && view !== 'chat' && (
            <InsightsView
              mode={view}
              live={dataVersion > 0}
              compareItems={compareItems}
              results={results}
              favorites={favorites}
              compareIds={compareIds}
              onToggleFavorite={toggleFavorite}
              onToggleCompare={toggleCompare}
              onClearCompare={() => setCompareIds([])}
              onSearch={search}
              onCategory={openCategory}
            />
          )}
        </main>
      </div>

      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} onToast={showToast} />}

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-xl border border-line bg-panel px-4 py-2.5 text-sm text-slate-100 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
