import { Bot, Copy, Database, Gauge, History, Loader2, MessageSquare, Plus, RotateCcw, Send, Square, Telescope, ThumbsDown, ThumbsUp, Trash2, User, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { ItemCard } from '../components/ItemCard';
import { ComparisonTable, EmptyNote, Panel, ScatterWidget, SentimentDonut } from '../components/Widgets';
import { ITEMS } from '../data/mockData';
import { fetchMyQuota, rateAnswer, streamAI } from '../lib/aiClient';
import type { AiErrorCode, AiQuota, AiStep } from '../lib/aiClient';
import { chatLang } from '../lib/chatI18n';
import { useOpenItem } from '../lib/itemContext';
import { chatSearch } from '../lib/listingSource';
import { answerQuestion, metaForItems } from '../lib/searchEngine';
import type { ChatAnswer } from '../lib/searchEngine';
import { backendConfigured } from '../lib/supabase';
import { getLang, t } from '../lib/i18n';
import type { CategoryId, ChatMessage, Item } from '../types';

const MAX_INPUT = 500;

const SUGGESTIONS = [
  'Mənə 1000 manat dəyərinə qədər ən yaxşı elektrik gitarı de',
  '30 000 AZN-ə qədər ən etibarlı avtomobil hansıdır?',
  'Bakıda 2 otaqlı kirayə mənzil tap',
  'Oyun üçün ən yaxşı noutbuk',
];
const FOLLOW_UPS = ['Bu modellər arasında hansı daha etibarlıdır?', 'Ən ucuzu hansıdır?', 'Bunları müqayisə et', 'Rəylərdə nə deyilir?'];

/** Bu xətalarda "Yenidən cəhd et" mənalıdır (limit və qadağalarda yox) */
const RETRYABLE = new Set<AiErrorCode>(['rate_limited', 'overloaded', 'timeout', 'network', 'server']);

/** AI cavab verə bilməyəndə istifadəçiyə göstərilən səbəb */
function errorNotice(code: AiErrorCode, quota: AiQuota | null): string {
  const fallback = t('Bu cavabı daxili axtarış mühərriki hazırlayıb.');
  switch (code) {
    case 'limit':
      return `${t('Bugünkü AI limitiniz doldu ({n} sual). Limit gecə saat 00:00-da yenilənir.', { n: quota?.limit ?? '' })} ${fallback}`;
    case 'guest_limit':
      return `${t('Qonaqlar üçün gündəlik AI limiti doldu. Daxil olsanız, daha çox sual verə bilərsiniz.')} ${fallback}`;
    case 'off':
      return `${t('Hesabınız üçün AI söhbət bağlıdır.')} ${fallback}`;
    case 'disabled':
      return `${t('AI söhbət müvəqqəti söndürülüb.')} ${fallback}`;
    case 'blocked':
      return `${t('Hesabınız bloklandığı üçün AI əlçatan deyil.')} ${fallback}`;
    case 'rate_limited':
    case 'overloaded':
      return `${t('AI serveri hazırda məşğuldur. Bir az sonra yenidən cəhd edin.')} ${fallback}`;
    case 'refused':
      return `${t('AI bu suala cavab vermədi.')} ${fallback}`;
    case 'timeout':
      return `${t('AI vaxtında cavab vermədi.')} ${fallback}`;
    case 'network':
      return `${t('İnternet bağlantısı kəsildi.')} ${fallback}`;
    default:
      return t('AI əlçatan olmadı, cavabı daxili mühərrik hazırlayıb');
  }
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const plain = (s: string) => s.replace(/\*\*([^*\n]+)\*\*/g, '$1');

/** Cavab mətni: **qalın** yazılmış elan adları kliklənən linkə çevrilir */
function RichText({ text, items }: { text: string; items: Item[] }) {
  const open = useOpenItem();
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = /^\*\*([^*\n]+)\*\*$/.exec(part);
        if (!m) return <Fragment key={i}>{part}</Fragment>;
        const label = m[1].trim();
        const key = norm(label);
        const item = items.find((it) => norm(it.title) === key) ?? items.find((it) => key.includes(norm(it.title)) || norm(it.title).includes(key)) ?? ITEMS.find((it) => norm(it.title) === key);
        if (item && open) {
          return (
            <button key={i} type="button" onClick={() => open(item.id)} className="font-semibold text-sky2 underline decoration-sky2/40 underline-offset-2 transition hover:decoration-sky2">
              {label}
            </button>
          );
        }
        return (
          <strong key={i} className="font-semibold text-white">
            {label}
          </strong>
        );
      })}
    </>
  );
}

/** Axın zamanı göstərilən addımın adı */
function stepLabel(step: AiStep, deep: boolean): string {
  if (step === 'searching') return t('Bazada elan axtarılır…');
  if (step === 'writing') return t('Cavab yazılır…');
  return deep ? t('Sorğu təhlil olunur…') : t('Düşünürəm…');
}

/** Tarixçədə göstərilən söhbət */
export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
  count: number;
}

/** "bu gün 14:05", "dünən", "3 dek" */
function when(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (diff === 0) return `${t('bu gün')} ${time}`;
  if (diff === 1) return `${t('dünən')} ${time}`;
  // Brauzerlərin çoxunda Azərbaycan ay adları yoxdur, ona görə özümüz yazırıq
  const month = t(['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'][d.getMonth()]);
  return `${d.getDate()} ${month}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

interface Props {
  messages: ChatMessage[];
  chats: ChatSummary[];
  activeChat: string | null;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onClearChats: () => void;
  category: CategoryId | null;
  favorites: string[];
  compareIds: string[];
  onAppend: (msg: Omit<ChatMessage, 'id'>) => void;
  signedIn: boolean;
  onToast: (text: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
}

export function ChatView({
  messages,
  chats,
  activeChat,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onClearChats,
  category,
  favorites,
  compareIds,
  signedIn,
  onAppend,
  onToggleFavorite,
  onToggleCompare,
  onToast,
}: Props) {
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(plain(text));
      onToast(t('Cavab kopyalandı'));
    } catch {
      onToast(t('Kopyalamaq alınmadı'));
    }
  };

  const [input, setInput] = useState('');
  const [deep, setDeep] = useState(true);
  /** Cavab gözlənilir: hansı addımdadır və indiyədək gələn mətn */
  const [busy, setBusy] = useState<{ step: AiStep; text: string; deep: boolean } | null>(null);
  const [quota, setQuota] = useState<(AiQuota & { enabled?: boolean }) | null>(null);
  /** Bu sessiyada verilən 👍/👎 (usageId → rəy) */
  const [rated, setRated] = useState<Record<number, 1 | -1>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Tarixçədə silinməsi təsdiq gözləyən söhbət; 'all': hamısı */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Söhbət dəyişəndə açıq təsdiqlər bağlanır
  useEffect(() => {
    setConfirmClear(false);
    setConfirmDelete(null);
  }, [activeChat]);

  // Daxil olmuş istifadəçinin bu günkü limiti
  useEffect(() => {
    if (!backendConfigured || !signedIn) {
      setQuota(null);
      return;
    }
    let cancelled = false;
    fetchMyQuota().then((q) => !cancelled && q && setQuota(q));
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const lastItems: Item[] = [...messages].reverse().find((m) => m.role === 'assistant' && m.items?.length)?.items ?? [];
  const lastItemsRef = useRef(lastItems);
  lastItemsRef.current = lastItems;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const alive = useRef(true);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy?.step, Boolean(busy?.text)]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abortRef.current?.abort();
    };
  }, []);

  // Sual sahəsi mətnə görə böyüyür (ən çox ~6 sətir)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const send = async (raw: string, retry = false) => {
    const text = raw.trim().slice(0, MAX_INPUT);
    if (!text || busy) return;
    if (!retry) onAppend({ role: 'user', text });
    setInput('');
    const wasDeep = deep;

    // Uyğun elanları əvvəlcə daxili mühərrik seçir; AI lazım olsa bazada özü də axtarır.
    // Dili bilinməyən sual (məs. "Toyota Prius") əvvəlki sualın dilində cavablanır
    const prevQuestion = [...messagesRef.current].reverse().find((m) => m.role === 'user' && m.text !== text);
    // İlk sualın dili bilinmirsə, saytın seçilmiş dili götürülür
    const prevLang = prevQuestion ? chatLang(prevQuestion.text, getLang()) : getLang();
    // Aşağıda gözləmə var: tarixçə və son elanlar sual göndərilən andakı kimi qalsın
    const before = messagesRef.current;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy({ step: 'searching', text: '', deep: wasDeep });
    const rules: ChatAnswer = await answerQuestion(text, { lastItems: lastItemsRef.current, category, deep: wasDeep, prevLang, source: chatSearch }).catch(() => ({
      text: t('Axtarış alınmadı. İnternet bağlantısını yoxlayıb yenidən cəhd edin.'),
      items: [],
    }));
    if (!alive.current) return;
    const candidates = rules.pool ?? rules.items;

    // Baza qoşulmayıb (demo): cavabı daxili mühərrik yazır
    if (!backendConfigured) {
      setBusy({ step: 'thinking', text: '', deep: wasDeep });
      await new Promise((r) => window.setTimeout(r, wasDeep ? 700 : 350));
      if (!alive.current) return;
      setBusy(null);
      onAppend({ role: 'assistant', text: rules.text, items: rules.items, sources: rules.sources, deep: wasDeep });
      return;
    }

    // Tarixçə: uğursuz cavablar və təkrar göndərilən sualın özü çıxarılır
    let history = before.filter((m) => !(m.role === 'assistant' && m.retry));
    if (retry && history.length && history[history.length - 1].role === 'user' && history[history.length - 1].text === text) history = history.slice(0, -1);

    setBusy({ step: 'thinking', text: '', deep: wasDeep });

    const result = await streamAI({
      // Səhv yazılış düzəldilibsə, AI-yə də düzəldilmiş sual gedir
      question: rules.query ?? text,
      candidates,
      history,
      deep: wasDeep,
      signal: ctrl.signal,
      onStep: (step) => alive.current && setBusy((b) => (b ? { ...b, step } : b)),
      onText: (full) => alive.current && setBusy((b) => (b ? { ...b, text: full, step: full ? 'writing' : b.step } : b)),
      onQuota: (q) => alive.current && setQuota((old) => ({ ...old, ...q })),
    });
    if (abortRef.current === ctrl) abortRef.current = null;
    if (!alive.current) return;
    setBusy(null);

    if (result.ok) {
      onAppend({
        role: 'assistant',
        text: rules.note ? `${rules.note}\n\n${result.text}` : result.text,
        items: result.items,
        sources: rules.sources,
        deep: wasDeep,
        engine: 'ai',
        usageId: result.usageId ?? undefined,
      });
    } else if (result.error === 'aborted') {
      const partial = result.partial.trim();
      onAppend({
        role: 'assistant',
        text: partial || t('Cavab dayandırıldı.'),
        items: [],
        deep: wasDeep,
        engine: partial ? 'ai' : undefined,
        notice: partial ? t('Cavab dayandırıldı.') : undefined,
        retry: text,
      });
    } else {
      onAppend({
        role: 'assistant',
        text: rules.text,
        items: rules.items,
        sources: rules.sources,
        deep: wasDeep,
        engine: 'rules',
        notice: errorNotice(result.error, result.quota),
        retry: RETRYABLE.has(result.error) ? text : undefined,
      });
    }
  };

  const stop = () => abortRef.current?.abort();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  // Enter göndərir, Shift+Enter yeni sətir
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  };

  const rate = async (usageId: number, value: 1 | -1) => {
    const before = rated[usageId];
    const next = before === value ? null : value;
    setRated((r) => {
      const copy = { ...r };
      if (next === null) delete copy[usageId];
      else copy[usageId] = next;
      return copy;
    });
    const ok = await rateAnswer(usageId, next);
    if (!ok) {
      setRated((r) => {
        const copy = { ...r };
        if (before) copy[usageId] = before;
        else delete copy[usageId];
        return copy;
      });
      onToast(t('Rəyi saxlamaq alınmadı'));
    } else if (next) {
      onToast(t('Rəyiniz üçün təşəkkürlər'));
    }
  };

  const meta = metaForItems(lastItems);
  const chipsToShow = (messages.length === 0 ? SUGGESTIONS : lastItems.length ? FOLLOW_UPS : SUGGESTIONS.slice(0, 2)).map((s) => t(s));
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      {/* Söhbət */}
      <section className="card relative flex h-[calc(100dvh-236px)] min-h-[420px] flex-col overflow-hidden sm:h-[calc(100dvh-210px)] lg:h-[calc(100vh-140px)] lg:min-h-[520px]">
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            aria-controls="chat-history"
            title={t('Söhbət tarixçəsi')}
            className={`relative grid h-9 w-9 place-items-center rounded-xl transition ${historyOpen ? 'bg-sky2 text-[#fff]' : 'bg-sky2/15 text-sky2 hover:bg-sky2/25'}`}
          >
            <History size={18} />
            <span className="sr-only">{t('Söhbət tarixçəsi')}</span>
            {chats.length > 0 && (
              <span className="num absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold text-[#fff]">{chats.length}</span>
            )}
          </button>
          <div className="mr-auto leading-tight">
            <h1 className="text-sm font-semibold text-white">{t('AI Söhbət')}</h1>
            <p className="text-[11px] text-slate-400">
              {t('AZ, EN, RU dillərində soruşun.')} {signedIn ? t('Söhbət hesabınızda saxlanılır.') : t('Söhbət bu brauzerdə saxlanılır.')}
            </p>
          </div>
          {quota && (
            <span
              className={`chip !py-1 text-[11px] ${quota.limit === 0 || quota.enabled === false ? '!border-rose-500/40 !text-rose-300' : left === 0 ? '!border-rate/50 !text-amber-200' : ''}`}
              title={t('Bu gün verə biləcəyiniz AI suallarının sayı. Gecə saat 00:00-da yenilənir.')}
            >
              <Gauge size={12} className="text-sky2" />
              {quota.limit === 0 || quota.enabled === false ? t('AI bağlıdır') : t('Bu gün: {n} / {m} sual qalıb', { n: left ?? 0, m: quota.limit })}
            </span>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={deep}
            onClick={() => setDeep((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition ${deep ? 'border-sky2/50 bg-sky2/10 text-sky2' : 'border-line text-slate-400'}`}
          >
            <Telescope size={14} /> {t('Dərin araşdırma')}
            <span className={`relative h-4 w-7 rounded-full transition ${deep ? 'bg-sky2' : 'bg-slate-600'}`}>
              <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${deep ? 'left-3.5' : 'left-0.5'}`} />
            </span>
          </button>
          {messages.length > 0 && !confirmClear && (
            <button type="button" onClick={onNewChat} disabled={Boolean(busy)} title={t('Bu söhbət tarixçədə qalır')} className="btn-ghost !px-3 !py-1.5 text-xs">
              <Plus size={14} /> {t('Yeni söhbət')}
            </button>
          )}
          {messages.length > 0 &&
            (confirmClear ? (
              <span className="flex items-center gap-1.5 text-xs text-slate-300">
                {t('Bu söhbət silinsin?')}
                <button
                  type="button"
                  className="btn-ghost !border-rose-500/50 !px-2.5 !py-1 text-xs !text-rose-300"
                  onClick={() => {
                    if (activeChat) onDeleteChat(activeChat);
                    setConfirmClear(false);
                    onToast(t('Söhbət silindi'));
                  }}
                >
                  {t('Bəli, sil')}
                </button>
                <button type="button" className="btn-ghost !px-2.5 !py-1 text-xs" onClick={() => setConfirmClear(false)}>
                  {t('Xeyr')}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={Boolean(busy)}
                title={t('Bu söhbəti tarixçədən sil')}
                className="btn-ghost !px-3 !py-1.5 text-xs hover:!border-rose-500/50 hover:!text-rose-300"
              >
                <Trash2 size={14} /> {t('Sil')}
              </button>
            ))}
        </header>

        {/* Söhbət tarixçəsi */}
        {historyOpen && (
          <>
            <button type="button" aria-label={t('Tarixçəni bağla')} className="absolute inset-0 z-10 bg-black/40" onClick={() => setHistoryOpen(false)} />
            <aside id="chat-history" className="auth-in absolute inset-y-0 left-0 z-20 flex w-[min(320px,90%)] flex-col border-r border-line bg-panel shadow-2xl">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <History size={16} className="text-sky2" />
                <h2 className="mr-auto text-sm font-semibold text-white">{t('Söhbət tarixçəsi')}</h2>
                <button type="button" onClick={() => setHistoryOpen(false)} aria-label={t('Bağla')} className="rounded-lg p-1 text-slate-400 hover:text-white">
                  <X size={16} />
                </button>
              </div>
              <div className="px-3 pt-3">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    onNewChat();
                    setHistoryOpen(false);
                  }}
                  className="btn-primary w-full !py-2 text-sm"
                >
                  <Plus size={15} /> {t('Yeni söhbət')}
                </button>
              </div>
              <ul className="scroll-thin flex-1 space-y-1 overflow-y-auto p-3">
                {chats.length === 0 && <li className="px-2 py-6 text-center text-xs text-slate-500">{t('Hələ söhbət yoxdur. İlk sualınızı yazın, burada görünəcək.')}</li>}
                {chats.map((c) => {
                  const active = c.id === activeChat;
                  return (
                    <li key={c.id} className="group relative">
                      {confirmDelete === c.id ? (
                        <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-slate-200">
                          <span className="mr-auto">{t('Silinsin?')}</span>
                          <button
                            type="button"
                            className="rounded-lg px-2 py-1 font-semibold text-rose-300 hover:bg-rose-500/20"
                            onClick={() => {
                              onDeleteChat(c.id);
                              setConfirmDelete(null);
                            }}
                          >
                            {t('Sil')}
                          </button>
                          <button type="button" className="rounded-lg px-2 py-1 text-slate-400 hover:text-white" onClick={() => setConfirmDelete(null)}>
                            {t('Xeyr')}
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => {
                              onSelectChat(c.id);
                              setHistoryOpen(false);
                            }}
                            aria-current={active ? 'true' : undefined}
                            className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 pr-9 text-left transition disabled:opacity-60 ${
                              active ? 'border-sky2/50 bg-sky2/10' : 'border-transparent hover:border-line hover:bg-white/[0.03]'
                            }`}
                          >
                            <MessageSquare size={15} className={`mt-0.5 shrink-0 ${active ? 'text-sky2' : 'text-slate-500'}`} />
                            <span className="min-w-0">
                              <span className={`block truncate text-sm ${active ? 'font-semibold text-white' : 'text-slate-200'}`}>{c.title}</span>
                              <span className="num block text-[11px] text-slate-500">
                                {when(c.updatedAt)} · {t('{n} mesaj', { n: c.count })}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => setConfirmDelete(c.id)}
                            aria-label={t('“{q}” söhbətini sil', { q: c.title })}
                            className="absolute right-2 top-2.5 rounded-lg p-1 text-slate-500 opacity-0 transition hover:text-rose-300 focus:opacity-100 group-hover:opacity-100"
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              {chats.length > 0 && (
                <div className="border-t border-line px-3 py-2.5 text-xs">
                  {confirmDelete === 'all' ? (
                    <div className="flex items-center gap-2">
                      <span className="mr-auto text-slate-300">{t('Bütün söhbətlər silinsin?')}</span>
                      <button
                        type="button"
                        className="rounded-lg px-2 py-1 font-semibold text-rose-300 hover:bg-rose-500/20"
                        onClick={() => {
                          onClearChats();
                          setConfirmDelete(null);
                          onToast(t('Söhbət tarixçəsi təmizləndi'));
                        }}
                      >
                        {t('Bəli')}
                      </button>
                      <button type="button" className="rounded-lg px-2 py-1 text-slate-400 hover:text-white" onClick={() => setConfirmDelete(null)}>
                        {t('Xeyr')}
                      </button>
                    </div>
                  ) : (
                    <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmDelete('all')} className="inline-flex items-center gap-1.5 text-slate-500 hover:text-rose-300">
                      <Trash2 size={13} /> {t('Bütün tarixçəni sil')}
                    </button>
                  )}
                </div>
              )}
            </aside>
          </>
        )}

        <div className="scroll-thin flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5" aria-live="polite">
          {messages.length === 0 && !busy && (
            <div className="mx-auto max-w-md pt-8 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand to-sky2 text-white">
                <Bot size={26} />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">{t('Nəyi araşdıraq?')}</h2>
              <p className="mt-1.5 text-sm text-slate-400">{t('Büdcəni və nə axtardığınızı yazın. Cavabla birlikdə sağ paneldə müqayisə cədvəli və qrafiklər yenilənəcək.')}</p>
            </div>
          )}

          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex justify-end gap-2">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-r from-brand to-sky-500 px-4 py-2.5 text-sm text-white">{m.text}</p>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line text-slate-300">
                  <User size={15} />
                </span>
              </div>
            ) : (
              <div key={m.id} className="flex animate-rise gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky2/15 text-sky2">
                  <Bot size={15} />
                </span>
                <div className="min-w-0 max-w-[92%] space-y-3">
                  <div className="whitespace-pre-line rounded-2xl rounded-bl-md border border-line bg-night/60 px-4 py-3 text-sm leading-relaxed text-slate-200">
                    <RichText text={m.text} items={m.items ?? []} />
                  </div>
                  {m.items && m.items.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                      {m.items.map((item, idx) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          compact
                          badge={idx === 0 ? t('Ən uyğun') : undefined}
                          favorite={favorites.includes(item.id)}
                          compared={compareIds.includes(item.id)}
                          compareDisabled={compareIds.length >= 3}
                          onToggleFavorite={onToggleFavorite}
                          onToggleCompare={onToggleCompare}
                        />
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <button type="button" onClick={() => copy(m.text)} className="inline-flex items-center gap-1 hover:text-white">
                      <Copy size={12} /> {t('Kopyala')}
                    </button>
                    {m.engine === 'ai' && m.usageId !== undefined && (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => rate(m.usageId as number, 1)}
                          aria-pressed={rated[m.usageId] === 1}
                          aria-label={t('Faydalı cavab')}
                          title={t('Faydalı cavab')}
                          className={`rounded-md p-1 transition ${rated[m.usageId] === 1 ? 'bg-good/15 text-good' : 'hover:text-white'}`}
                        >
                          <ThumbsUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => rate(m.usageId as number, -1)}
                          aria-pressed={rated[m.usageId] === -1}
                          aria-label={t('Faydasız cavab')}
                          title={t('Faydasız cavab')}
                          className={`rounded-md p-1 transition ${rated[m.usageId] === -1 ? 'bg-rose-500/15 text-rose-300' : 'hover:text-white'}`}
                        >
                          <ThumbsDown size={12} />
                        </button>
                      </span>
                    )}
                    {m.retry && (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => send(m.retry as string, true)}
                        className="inline-flex items-center gap-1 font-medium text-sky2 hover:text-white disabled:opacity-50"
                      >
                        <RotateCcw size={12} /> {t('Yenidən cəhd et')}
                      </button>
                    )}
                    {m.notice ? (
                      <span className={m.engine === 'rules' ? 'text-amber-200/80' : ''}>{m.notice}</span>
                    ) : (
                      backendConfigured &&
                      m.engine && <span>{m.engine === 'ai' ? t('Cavabı AI modeli yazıb, elanlar bazadan götürülüb') : t('AI əlçatan olmadı, cavabı daxili mühərrik hazırlayıb')}</span>
                    )}
                  </div>
                  {m.sources && (
                    <div className="flex flex-wrap gap-2">
                      {m.sources.map((s) => (
                        <span key={s.label} className="chip !py-1 text-[11px]">
                          <Database size={12} className="text-sky2" /> {s.label}: <b className="num font-semibold text-white">{s.count}</b>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ),
          )}

          {busy && (
            <div className="flex gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky2/15 text-sky2">
                <Bot size={15} />
              </span>
              <div className="min-w-0 max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-night/60 px-4 py-3">
                {busy.text ? (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
                    <RichText text={busy.text} items={[]} />
                    <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-sky2 align-text-bottom" aria-hidden="true" />
                  </p>
                ) : (
                  <p className="flex items-center gap-2 text-xs font-semibold text-sky2">
                    <Loader2 size={13} className="animate-spin" />
                    {stepLabel(busy.step, busy.deep)}
                  </p>
                )}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <footer className="border-t border-line px-4 py-3 sm:px-5">
          <div className="scroll-thin mb-2.5 flex gap-2 overflow-x-auto pb-1">
            {chipsToShow.map((s) => (
              <button key={s} type="button" disabled={Boolean(busy)} onClick={() => send(s)} className="chip shrink-0 transition hover:border-sky2/50 hover:text-white disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="flex items-end gap-2">
            <div className="relative flex-1">
              <textarea
                ref={inputRef}
                value={input}
                rows={1}
                maxLength={MAX_INPUT}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={t('Sualınızı yazın…')}
                aria-label={t('Sualınız')}
                className="field scroll-thin block w-full resize-none !rounded-2xl !py-3 leading-snug"
              />
              {input.length > MAX_INPUT - 100 && (
                <span className="num pointer-events-none absolute bottom-1 right-3 text-[10px] text-slate-500">
                  {input.length}/{MAX_INPUT}
                </span>
              )}
            </div>
            {busy && backendConfigured ? (
              <button type="button" onClick={stop} className="btn-ghost !rounded-2xl !px-4 !py-3" aria-label={t('Dayandır')} title={t('Dayandır')}>
                <Square size={15} className="fill-current" />
              </button>
            ) : (
              <button type="submit" className="btn-primary !rounded-2xl !px-4 !py-3" disabled={!input.trim() || Boolean(busy)} aria-label={t('Göndər')}>
                <Send size={17} />
              </button>
            )}
          </form>
          <p className="mt-1.5 hidden text-[10px] text-slate-600 sm:block">{t('Enter: göndər · Shift+Enter: yeni sətir')}</p>
        </footer>
      </section>

      {/* Sinxron analitika */}
      <aside className="space-y-5">
        {lastItems.length === 0 ? (
          <Panel title={t('Sinxron analitika')}>
            <EmptyNote>{t('İlk cavabdan sonra müqayisə cədvəli, qiymət qrafiki və rəylərin təhlili burada görünəcək.')}</EmptyNote>
          </Panel>
        ) : (
          <>
            <ComparisonTable items={lastItems} meta={meta} title={t('Müqayisə cədvəli: son cavab')} />
            <ScatterWidget items={lastItems} meta={meta} highlightId={lastItems[0]?.id} />
            <SentimentDonut items={lastItems} focus={lastItems[0]} />
          </>
        )}
      </aside>
    </div>
  );
}
