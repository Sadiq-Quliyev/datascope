import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Supabase müştərisi. ".env.local" doldurulmayıbsa null olur və
 * tətbiq demo məlumatla, hesabsız rejimdə işləyir.
 */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;

export const backendConfigured = supabase !== null;
