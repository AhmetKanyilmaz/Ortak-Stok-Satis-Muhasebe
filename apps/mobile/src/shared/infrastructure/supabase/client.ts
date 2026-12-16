import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { secureSessionStorage } from './secure-session-storage';

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

/**
 * Resolves the Supabase URL for the active device runtime.
 * On Android emulators, `127.0.0.1` / `localhost` refers to the guest VM loopback,
 * so local dev URLs are transparently routed through `10.0.2.2` (host bridge).
 */
export function resolveRuntimeSupabaseUrl(configuredUrl: string): string {
  const trimmed = configuredUrl.trim();
  if (Platform.OS !== 'android') {
    return trimmed;
  }
  return trimmed.replace(/^http:\/\/(127\.0\.0\.1|localhost)(?=[:/]|$)/i, 'http://10.0.2.2');
}

function assertNotServiceRoleKey(key: string): void {
  if (key.startsWith('sb_secret_')) {
    throw new SupabaseConfigError(
      'SECURITY_VIOLATION: Supabase secret/service_role key must never be loaded in the mobile client.',
    );
  }
  // Inspect JWT payload role if key is a 3-part JWT (anon vs service_role)
  const parts = key.split('.');
  if (parts.length === 3 && parts[1] && typeof globalThis.atob === 'function') {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const decoded = globalThis.atob(normalized);
      if (decoded.includes('"role":"service_role"')) {
        throw new SupabaseConfigError(
          'SECURITY_VIOLATION: service_role JWT detected in EXPO_PUBLIC_SUPABASE_ANON_KEY.',
        );
      }
    } catch (error) {
      if (error instanceof SupabaseConfigError) {
        throw error;
      }
    }
  }
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const rawUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

  if (!rawUrl.trim() || !anonKey) {
    throw new SupabaseConfigError(
      'Supabase yapılandırması eksik (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY).',
    );
  }

  assertNotServiceRoleKey(anonKey);

  const url = resolveRuntimeSupabaseUrl(rawUrl);

  cachedClient = createClient(url, anonKey, {
    auth: {
      storage: secureSessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });

  return cachedClient;
}
