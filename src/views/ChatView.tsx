import { Bot, Check, Copy, Database, History, Loader2, MessageSquare, Plus, Send, Telescope, Trash2, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ItemCard } from '../components/ItemCard';
import { ComparisonTable, EmptyNote, Panel, ScatterWidget, SentimentDonut } from '../components/Widgets';
import { askAI } from '../lib/aiClient';
import { chatLang } from '../lib/chatI18n';
import { answerQuestion, metaForItems, smallTalk } from '../lib/searchEngine';
import { backendConfigured } from '../lib/supabase';
import { getLang, t } from '../lib/i18n';
import type { CategoryId, ChatMessage, Item } from '../types';

const QUICK_STEPS = ['Sorğu təhlil olunur', 'Uyğun elanlar sıralanır'];
const DEEP_STEPS = [
  'Sorğunun dili və niyyəti müəyyən edilir',
  'Elan bazasında uyğun variantlar axtarılır',
  'İstifadəçi rəyləri oxunur və qruplaşdırılır',
  'Qiymət və texniki göstəricilər müqayisə olunur',
  'Etibarlılıq balı hesablanır və nəticə hazırlanır',
];

const SUGGESTIONS = [
  'Mənə 1000 manat dəyərinə qədər ən yaxşı elektrik gitarı de',
  '30 000 AZN-ə qədər ən etibarlı avtomobil hansıdır?',
  'Bakıda 2 otaqlı kirayə mənzil tap',
  'Oyun üçün ən yaxşı noutbuk',
];
const FOLLOW_UPS = ['Bu modellər arasında hansı daha etibarlıdır?', 'Ən ucuzu hansıdır?', 'Bunları müqayisə et', 'Rəylərdə nə deyilir?'];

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
      await navigator.clipboard.writeText(text);
      onToast(t('Cavab kopyalandı'));
    } catch {
      onToast(t('Kopyalamaq alınmadı'));
    }
  };

  const [input, setInput] = useState('');
  const [deep, setDeep] = useState(true);
  const [thinking, setThinking] = useState<{ steps: string[]; done: number } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Tarixçədə silinməsi təsdiq gözləyən söhbət; 'all': hamısı */
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Söhbət dəyişəndə açıq təsdiqlər bağlanır
  useEffect(() => {
    setConfirmClear(false);
    setConfirmDelete(null);
  }, [activeChat]);
  const timers = useRef<number[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

  const lastItems: Item[] = [...messages].reverse().find((m) => m.role === 'assistant' && m.items?.length)?.items ?? [];
  const lastItemsRef = useRef(lastItems);
  lastItemsRef.current = lastItems;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const alive = useRef(true);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, thinking?.done]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || thinking) return;
    onAppend({ role: 'user', text });
    setInput('');
    const steps = (deep ? DEEP_STEPS : QUICK_STEPS).map((s) => t(s));
    const delay = deep ? 650 : 400;
    const wasDeep = deep;
    setThinking({ steps, done: 0 });
    steps.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => setThinking((t) => (t ? { ...t, done: i + 1 } : t)), (i + 1) * delay));
    });
    // Uyğun elanları daxili mühərrik seçir; real AI qoşulubsa, cavab mətnini o yazır.
    // Dili bilinməyən sual (məs. "Toyota Prius") əvvəlki sualın dilində cavablanır
    const prevQuestion = [...messagesRef.current].reverse().find((m) => m.role === 'user');
    // İlk sualın dili bilinmirsə, saytın seçilmiş dili götürülür
    const prevLang = prevQuestion ? chatLang(prevQuestion.text, getLang()) : getLang();
    const rules = answerQuestion(text, { lastItems: lastItemsRef.current, category, deep: wasDeep, prevLang });
    const candidates = rules.pool ?? rules.items;
    // Uyğun elan tapılmayıbsa, AI-yə boş siyahı göndərmirik: daxili mühərrikin izahı
    // ("X üzrə elan yoxdur, amma ... kateqoriyasında N elan var") daha faydalıdır. Salamlaşma istisnadır.
    const useAI = backendConfigured && (candidates.length > 0 || Boolean(smallTalk(text)));
    // Səhv yazılış düzəldilibsə, AI-yə də düzəldilmiş sual gedir
    const aiRequest = useAI ? askAI(rules.query ?? text, candidates, messagesRef.current, wasDeep) : Promise.resolve(null);

    timers.current.push(
      window.setTimeout(async () => {
        const ai = await aiRequest;
        if (!alive.current) return;
        if (ai) {
          const picked = ai.ids.map((id) => candidates.find((c) => c.id === id)).filter((c): c is Item => Boolean(c));
          onAppend({ role: 'assistant', text: rules.note ? `${rules.note}

${ai.text}` : ai.text, items: picked, sources: rules.sources, deep: wasDeep, engine: 'ai' });
        } else {
          // AI qəsdən çağırılmayıbsa (uyğun elan yoxdur), "AI əlçatan olmadı" yazısı göstərilmir
          onAppend({ role: 'assistant', text: rules.text, items: rules.items, sources: rules.sources, deep: wasDeep, engine: useAI ? 'rules' : undefined });
        }
        setThinking(null);
        timers.current = [];
      }, steps.length * delay + 350),
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  const meta = metaForItems(lastItems);
  const chipsToShow = (messages.length === 0 ? SUGGESTIONS : lastItems.length ? FOLLOW_UPS : SUGGESTIONS.slice(0, 2)).map((s) => t(s));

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
          <button
            type="button"
            role="switch"
            aria-checked={deep}
            onClick={() => setDeep((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition ${
              deep ? 'border-sky2/50 bg-sky2/10 text-sky2' : 'border-line text-slate-400'
            }`}
          >
            <Telescope size={14} /> {t('Dərin araşdırma')}
            <span className={`relative h-4 w-7 rounded-full transition ${deep ? 'bg-sky2' : 'bg-slate-600'}`}>
              <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${deep ? 'left-3.5' : 'left-0.5'}`} />
            </span>
          </button>
          {messages.length > 0 && !confirmClear && (
            <button type="button" onClick={onNewChat} disabled={Boolean(thinking)} title={t('Bu söhbət tarixçədə qalır')} className="btn-ghost !px-3 !py-1.5 text-xs">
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
                disabled={Boolean(thinking)}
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
                  disabled={Boolean(thinking)}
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
                            disabled={Boolean(thinking)}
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
                            disabled={Boolean(thinking)}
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
                    <button type="button" disabled={Boolean(thinking)} onClick={() => setConfirmDelete('all')} className="inline-flex items-center gap-1.5 text-slate-500 hover:text-rose-300">
                      <Trash2 size={13} /> {t('Bütün tarixçəni sil')}
                    </button>
                  )}
                </div>
              )}
            </aside>
          </>
        )}

        <div className="scroll-thin flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5" aria-live="polite">
          {messages.length === 0 && !thinking && (
            <div className="mx-auto max-w-md pt-8 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand to-sky2 text-white">
                <Bot size={26} />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">{t('Nəyi araşdıraq?')}</h2>
              <p className="mt-1.5 text-sm text-slate-400">
                {t('Büdcəni və nə axtardığınızı yazın. Cavabla birlikdə sağ paneldə müqayisə cədvəli və qrafiklər yenilənəcək.')}
              </p>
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
                    {m.text}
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
                    {backendConfigured && m.engine && (
                      <span>{m.engine === 'ai' ? t('Cavabı AI modeli yazıb, elanlar bazadan götürülüb') : t('AI əlçatan olmadı, cavabı daxili mühərrik hazırlayıb')}</span>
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

          {thinking && (
            <div className="flex gap-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky2/15 text-sky2">
                <Bot size={15} />
              </span>
              <div className="rounded-2xl rounded-bl-md border border-line bg-night/60 px-4 py-3">
                <p className="mb-2 text-xs font-semibold text-sky2">{thinking.steps.length > 2 ? t('Mənbələr təhlil olunur…') : t('Düşünürəm…')}</p>
                <ol className="space-y-1.5 text-xs">
                  {thinking.steps.map((step, i) => {
                    const state = i < thinking.done ? 'done' : i === thinking.done ? 'active' : 'todo';
                    return (
                      <li key={step} className={`flex items-center gap-2 ${state === 'todo' ? 'text-slate-600' : state === 'done' ? 'text-slate-300' : 'text-white'}`}>
                        {state === 'done' ? (
                          <Check size={13} className="text-good" />
                        ) : state === 'active' ? (
                          <Loader2 size={13} className="animate-spin text-sky2" />
                        ) : (
                          <span className="ml-[3px] mr-[3px] h-[7px] w-[7px] rounded-full border border-slate-600" />
                        )}
                        {step}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <footer className="border-t border-line px-4 py-3 sm:px-5">
          <div className="scroll-thin mb-2.5 flex gap-2 overflow-x-auto pb-1">
            {chipsToShow.map((s) => (
              <button key={s} type="button" disabled={Boolean(thinking)} onClick={() => send(s)} className="chip shrink-0 transition hover:border-sky2/50 hover:text-white disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('Sualınızı yazın…')}
              aria-label={t('Sualınız')}
              className="field flex-1 !rounded-2xl !py-3"
            />
            <button type="submit" className="btn-primary !rounded-2xl !px-4" disabled={!input.trim() || Boolean(thinking)} aria-label={t('Göndər')}>
              <Send size={17} />
            </button>
          </form>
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
