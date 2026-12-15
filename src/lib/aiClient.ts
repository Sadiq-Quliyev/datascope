import { getItem, rememberItems } from '../data/mockData';
import { rowToItem } from './api';
import type { ChatMessage, Item } from '../types';
import { isServerSearch } from './listingSource';
import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';

/** Bu günkü AI limiti: used / limit */
export interface AiQuota {
  limit: number;
  used: number;
}

export type AiErrorCode =
  | 'limit' // istifadəçinin gündəlik limiti doldu
  | 'guest_limit' // qonaq limiti doldu
  | 'off' // admin bu istifadəçi üçün AI-ni bağlayıb (limit 0)
  | 'disabled' // admin AI-ni bütövlükdə söndürüb
  | 'blocked'
  | 'rate_limited'
  | 'overloaded'
  | 'refused'
  | 'timeout'
  | 'network'
  | 'aborted'
  | 'server';

export type AiResult = { ok: true; text: string; items: Item[]; usageId: number | null; quota: AiQuota | null } | { ok: false; error: AiErrorCode; partial: string; quota: AiQuota | null };

/** Axın zamanı göstərilən addım */
export type AiStep = 'thinking' | 'searching' | 'writing';

/** Modelə göndərilən yığcam elan təsviri (şəkil rəngi kimi lazımsız sahələr olmadan). */
function compact(item: Item) {
  return {
    id: item.id,
    category: item.category,
    title: item.title,
    details: item.subtitle,
    price: item.price,
    price_unit: item.priceUnit ?? '',
    city: item.city,
    deal: item.deal ?? '',
    rating: item.rating,
    reviews: item.reviews,
    reliability: item.reliability,
    specs: item.specs.map((s) => `${s.label}: ${s.value}`),
    pros: item.pros,
    cons: item.cons,
  };
}

/** Cavabın gəlməsi üçün ən çox gözləmə (yeni söz gəldikcə yenidən başlayır). */
const IDLE_TIMEOUT_MS = 45_000;

const SERVER_ERRORS: Record<string, AiErrorCode> = {
  limit: 'limit',
  guest_limit: 'guest_limit',
  off: 'off',
  disabled: 'disabled',
  blocked: 'blocked',
  rate_limited: 'rate_limited',
  overloaded: 'overloaded',
  refused: 'refused',
};

const asQuota = (o: { limit?: unknown; used?: unknown } | null | undefined): AiQuota | null =>
  o && typeof o.limit === 'number' && typeof o.used === 'number' ? { limit: o.limit, used: o.used } : null;

/** Elan id-lərini Item-ə çevirir: əvvəl namizədlərdə, sonra yüklənmiş elanlarda, sonra serverin göndərdiyi sətirlərdə axtarır. */
function resolveItems(ids: string[], candidates: Item[], rows: unknown[]): Item[] {
  const fromServer = new Map<string, Item>();
  rows.forEach((r) => {
    const item = r && typeof r === 'object' ? rowToItem(r as Record<string, unknown>) : null;
    if (item) fromServer.set(item.id, item);
  });
  // Kart açılanda getItem() onu tapsın
  if (isServerSearch()) rememberItems([...fromServer.values()].filter((i) => !getItem(i.id)));
  return ids.map((id) => candidates.find((c) => c.id === id) ?? getItem(id) ?? fromServer.get(id)).filter((x): x is Item => Boolean(x));
}

interface StreamOptions {
  question: string;
  candidates: Item[];
  history: ChatMessage[];
  deep: boolean;
  signal: AbortSignal;
  onStep: (step: AiStep) => void;
  onText: (fullText: string) => void;
  onQuota: (quota: AiQuota) => void;
}

/**
 * Sualı "ai-chat" Edge Function-a göndərir və cavabı söz-söz oxuyur.
 * Uğursuz olsa, səbəbi ilə birlikdə { ok: false } qaytarır; çağıran tərəf qayda əsaslı cavaba keçir.
 */
export async function streamAI(opts: StreamOptions): Promise<AiResult> {
  const { question, candidates, history, deep, signal, onStep, onText, onQuota } = opts;
  let text = '';
  let quota: AiQuota | null = null;
  const fail = (error: AiErrorCode): AiResult => ({ ok: false, error, partial: text, quota });

  if (!supabase || !supabaseUrl) return fail('server');

  // Daxil olmuş istifadəçinin tokeni; yoxdursa, anon açar (qonaq)
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? supabaseAnonKey;

  // "Dayandır" düyməsi və ya uzun sükut sorğunu kəsir
  const ctrl = new AbortController();
  let timedOut = false;
  let idle = 0;
  const arm = () => {
    window.clearTimeout(idle);
    idle = window.setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, IDLE_TIMEOUT_MS);
  };
  const onAbort = () => ctrl.abort();
  signal.addEventListener('abort', onAbort);
  arm();

  try {
    let res: Response;
    try {
      res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/ai-chat`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          question,
          deep,
          listings: candidates.slice(0, 12).map(compact),
          history: history.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 800) })),
        }),
      });
    } catch {
      return fail(signal.aborted ? 'aborted' : timedOut ? 'timeout' : 'network');
    }

    const type = res.headers.get('content-type') ?? '';

    // Xəta (limit və s.) və ya köhnə versiyalı funksiyanın JSON cavabı
    if (!type.includes('text/event-stream')) {
      let body: Record<string, unknown> = {};
      try {
        body = await res.json();
      } catch {
        // boş cavab
      }
      quota = asQuota(body as { limit?: unknown; used?: unknown });
      if (quota) onQuota(quota);
      if (!res.ok) return fail(SERVER_ERRORS[String(body.error)] ?? 'server');
      // Funksiya hələ yenilənməyibsə (köhnə versiya: { answer, picks })
      if (typeof body.answer === 'string' && body.answer.trim()) {
        const ids = Array.isArray(body.picks) ? body.picks.filter((x): x is string => typeof x === 'string') : [];
        onText(body.answer.trim());
        return { ok: true, text: body.answer.trim(), items: resolveItems(ids, candidates, []), usageId: null, quota };
      }
      return fail('server');
    }

    if (!res.body) return fail('server');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let usageId: number | null = null;
    let done: { picks: string[]; items: unknown[] } | null = null;
    let serverError: AiErrorCode | null = null;

    const handle = (event: string, raw: string) => {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(raw);
      } catch {
        return;
      }
      switch (event) {
        case 'meta':
          usageId = typeof payload.id === 'number' ? payload.id : null;
          quota = asQuota(payload as { limit?: unknown; used?: unknown });
          if (quota) onQuota(quota);
          break;
        case 'status':
          if (payload.step === 'searching' || payload.step === 'writing' || payload.step === 'thinking') onStep(payload.step);
          break;
        case 'delta':
          if (typeof payload.text === 'string') {
            text += payload.text;
            onText(text);
          }
          break;
        case 'reset':
          text = '';
          onText('');
          break;
        case 'done':
          done = {
            picks: Array.isArray(payload.picks) ? payload.picks.filter((x): x is string => typeof x === 'string') : [],
            items: Array.isArray(payload.items) ? payload.items : [],
          };
          break;
        case 'error':
          serverError = SERVER_ERRORS[String(payload.error)] ?? 'server';
          break;
      }
    };

    try {
      for (;;) {
        const { value, done: finished } = await reader.read();
        if (finished) break;
        arm();
        buffer += decoder.decode(value, { stream: true });
        let cut: number;
        while ((cut = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          let event = 'message';
          const lines: string[] = [];
          chunk.split('\n').forEach((line) => {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) lines.push(line.slice(5).trimStart());
          });
          if (lines.length) handle(event, lines.join('\n'));
        }
      }
    } catch {
      return fail(signal.aborted ? 'aborted' : timedOut ? 'timeout' : 'network');
    }

    const err = serverError as AiErrorCode | null;
    if (err) return fail(err);
    const final = done as { picks: string[]; items: unknown[] } | null;
    if (!final || !text.trim()) return fail('server');
    return { ok: true, text: text.trim(), items: resolveItems(final.picks, candidates, final.items), usageId, quota };
  } finally {
    window.clearTimeout(idle);
    signal.removeEventListener('abort', onAbort);
  }
}

/** Daxil olmuş istifadəçinin bu günkü limiti (upgrade-v12.sql yoxdursa, null). */
export async function fetchMyQuota(): Promise<(AiQuota & { enabled: boolean }) | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('ai_my_quota');
  if (error || !data || typeof data !== 'object') return null;
  const o = data as Record<string, unknown>;
  const q = asQuota(o as { limit?: unknown; used?: unknown });
  return q ? { ...q, enabled: o.enabled !== false } : null;
}

/** Cavaba 👍 (1) / 👎 (-1); null rəyi geri götürür. */
export async function rateAnswer(usageId: number, rating: 1 | -1 | null): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('ai_rate', { p_id: usageId, p_rating: rating });
  return !error;
}
