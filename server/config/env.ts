export function getSupabaseUrl(): string {
  return (
    process.env.SUPABASE_URL ||
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
}

export function getSupabaseServiceKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceKey();
  return Boolean(url && key && url.startsWith('http'));
}

export function getCompanionAiEdgeFunctionName(): string {
  const configured = (
    process.env.COMPANION_DEEPSEEK_AI_FUNCTION ||
    process.env.COMPANION_DEEPSEEK_AI ||
    'companion-deepseek-ai'
  ).trim();

  // If user configured a slug name, use it; otherwise default to companion-deepseek-ai
  if (/^[a-zA-Z0-9_-]{2,80}$/.test(configured)) {
    return configured;
  }
  return 'companion-deepseek-ai';
}

export function getPayPalConfig() {
  const clientId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const mode = process.env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox';
  const meHandle = (process.env.PAYPAL_ME_HANDLE || 'saboor10').trim();
  const webhookId = (process.env.PAYPAL_WEBHOOK_ID || '').trim();
  const baseUrl =
    mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  return {
    clientId,
    clientSecret,
    mode: mode as 'live' | 'sandbox',
    meHandle,
    webhookId,
    baseUrl,
    configured: Boolean(clientId && clientSecret),
  };
}

export function useSupabaseEdgeFunctions(): boolean {
  if (!isSupabaseConfigured()) return false;
  return process.env.USE_SUPABASE_EDGE_FUNCTIONS !== 'false';
}

/** Direct DeepSeek API config from `.env` used by Code Studio (games & interactive apps). */
export function getDeepSeekDirectConfig() {
  const apiKey = (process.env.DEEPSEEK_API_KEY || '').trim();
  const model = (process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim();
  const rawBase = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1')
    .trim()
    .replace(/\/+$/, '');
  const apiBaseUrl = rawBase.replace(/\/chat\/completions$/i, '');
  const baseUrl = `${apiBaseUrl}/chat/completions`;
  return {
    apiKey,
    model,
    apiBaseUrl,
    baseUrl,
    configured: Boolean(apiKey),
  };
}

/** Companion AI is DeepSeek-powered (direct API key or Supabase Edge Function). */
export function isAiConfigured(): boolean {
  return getDeepSeekDirectConfig().configured || (isSupabaseConfigured() && useSupabaseEdgeFunctions());
}

export function getAppBaseUrl(reqHost?: string, protocol = 'https'): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'MY_APP_URL') {
    return configured;
  }
  if (reqHost) {
    return `${protocol}://${reqHost}`;
  }
  return 'http://localhost:3000';
}

export function getProductAssetsBucket(): string {
  const configured = (process.env.SUPABASE_ASSETS_BUCKET || 'product-assets').trim();
  return /^[a-z0-9][a-z0-9_-]{1,62}$/.test(configured) ? configured : 'product-assets';
}

export function getSignedUrlTtlSeconds(): number {
  const parsed = Number(process.env.SIGNED_URL_TTL_SECONDS || 300);
  if (!Number.isFinite(parsed)) return 300;
  return Math.max(60, Math.min(900, Math.floor(parsed)));
}
