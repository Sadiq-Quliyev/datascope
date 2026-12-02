import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/^["']|["']$/g, '');
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim().replace(/^["']|["']$/g, '');

/** ".env.local" səhv doldurulubsa, səbəb burada saxlanılır və ekranda göstərilir. */
export let configError: string | null = null;

function init(): SupabaseClient | null {
  if (!url && !anonKey) return null; // qurulmayıb: demo rejim
  if (!url || !anonKey) {
    configError = '.env.local faylında VITE_SUPABASE_URL və VITE_SUPABASE_ANON_KEY dəyərlərinin ikisi də olmalıdır.';
    return null;
  }
  if (!/^https?:\/\/[^\s]+$/i.test(url)) {
    configError = 'VITE_SUPABASE_URL düzgün deyil. O, https:// ilə başlamalıdır, məsələn: https://abcd1234.supabase.co';
    return null;
  }
  try {
    return createClient(url, anonKey);
  } catch (err) {
    configError = `Supabase qoşulmadı: ${err instanceof Error ? err.message : 'naməlum xəta'}`;
    return null;
  }
}

/**
 * Supabase müştərisi. ".env.local" doldurulmayıbsa və ya səhvdirsə null olur və
 * tətbiq demo məlumatla, hesabsız rejimdə işləyir.
 */
export const supabase: SupabaseClient | null = init();

export const backendConfigured = supabase !== null;
