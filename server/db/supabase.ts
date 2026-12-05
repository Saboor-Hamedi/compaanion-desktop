import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServiceKey, getSupabaseUrl, isSupabaseConfigured } from '../config/env.ts';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase environment variables are not configured.');
  }

  if (!cachedClient) {
    cachedClient = createClient(getSupabaseUrl(), getSupabaseServiceKey(), {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return cachedClient;
}

export async function invokeSupabaseEdgeFunction<T = Record<string, unknown>>(
  functionName: string,
  payload: Record<string, unknown>
): Promise<{ data: T | null; error: string | null; status: number }> {
  const baseUrl = getSupabaseUrl();
  const key = getSupabaseServiceKey();
  if (!baseUrl || !key) {
    return { data: null, error: 'Supabase is not configured.', status: 500 };
  }

  try {
    const res = await fetch(`${baseUrl}/functions/v1/${encodeURIComponent(functionName)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        apikey: key,
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMessage =
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        (parsed && typeof parsed.message === 'string' && parsed.message) ||
        `Edge function ${functionName} failed (${res.status})`;
      return { data: null, error: errMessage, status: res.status };
    }

    return { data: (parsed as T) ?? null, error: null, status: res.status };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Failed to reach Supabase Edge Function.',
      status: 502,
    };
  }
}
