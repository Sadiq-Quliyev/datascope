import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/^["']|["']$/g, '');
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim().replace(/^["']|["']$/g, '');

/** ".env.local" səhv doldurulubsa, səbəb burada saxlanılır və ekranda göstərilir. */
export let configError: string | null = null;

function init(): SupabaseClient | null {
  if (!supabaseUrl && !supabaseAnonKey) return null; // qurulmayıb: demo rejim
  if (!supabaseUrl || !supabaseAnonKey) {
    configError = '.env.local faylında VITE_SUPABASE_URL və VITE_SUPABASE_ANON_KEY dəyərlərinin ikisi də olmalıdır.';
    return null;
  }
  if (!/^https?:\/\/[^\s]+$/i.test(supabaseUrl)) {
    configError = 'VITE_SUPABASE_URL düzgün deyil. O, https:// ilə başlamalıdır, məsələn: https://abcd1234.supabase.co';
    return null;
  }
  try {
    return createClient(supabaseUrl, supabaseAnonKey);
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
