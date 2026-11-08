import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | undefined;

export function getSupabaseClient(): SupabaseClient {
  if (typeof window === 'undefined') throw new Error('Supabase browser client requires a browser');
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url?.trim()) throw new Error('NEXT_PUBLIC_SUPABASE_URL is required');
  if (!anonKey?.trim()) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is required');
  client = createClient(url, anonKey, { auth: {
    flowType: 'pkce', detectSessionInUrl: false,
    // 탭 세션만 유지하며 토큰이나 개인정보 프로필을 localStorage에 저장하지 않는다.
    storage: window.sessionStorage,
  } });
  return client;
}
