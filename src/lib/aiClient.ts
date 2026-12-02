import type { ChatMessage, Item } from '../types';
import { supabase } from './supabase';

export interface AiReply {
  text: string;
  ids: string[];
}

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

const TIMEOUT_MS = 40_000;

/**
 * Sualı "ai-chat" Edge Function-a göndərir. Backend qurulmayıbsa, limit dolubsa
 * və ya xəta baş veribsə null qaytarır; çağıran tərəf qayda əsaslı cavaba keçir.
 */
export async function askAI(question: string, candidates: Item[], history: ChatMessage[], deep: boolean): Promise<AiReply | null> {
  if (!supabase) return null;
  const call = supabase.functions.invoke('ai-chat', {
    body: {
      question,
      deep,
      listings: candidates.slice(0, 12).map(compact),
      history: history.slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 800) })),
    },
  });
  const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), TIMEOUT_MS));
  try {
    const result = await Promise.race([call, timeout]);
    if (!result || result.error) return null;
    const data = result.data as { answer?: unknown; picks?: unknown } | null;
    if (!data || typeof data.answer !== 'string' || !data.answer.trim()) return null;
    const ids = Array.isArray(data.picks) ? data.picks.filter((x): x is string => typeof x === 'string') : [];
    return { text: data.answer.trim(), ids };
  } catch {
    return null;
  }
}
