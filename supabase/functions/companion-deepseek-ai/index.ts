// Supabase Edge Function: companion-deepseek-ai
//
// Deno runtime. Handles Companion's AI workloads with DeepSeek:
//   { action: "chat",     message, mode, history, systemPrompt, prompt, context }
//   { action: "code",     prompt, history, systemPrompt, temperature, maxTokens }
//   { action: "generate", prompt, tone, systemPrompt }
//
// The server (server/services/ai.ts) sends turn-by-turn prompts and a
// retrieved RAG context of public posts so answers cite real Companion links.
// Responses: chat -> { answer, followUps? }; generate -> { title, content, category, tags }.
//
// Deploy:
//   supabase functions deploy companion-deepseek-ai --project-ref <ref>
// Required secrets:
//   supabase secrets set DEEPSEEK_API_KEY=sk-... [DEEPSEEK_MODEL=deepseek-chat]

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_MODEL = 'deepseek-chat';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

interface ChatPayload {
  action?: 'chat' | 'code';
  message?: string;
  mode?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  systemPrompt?: string;
  prompt?: string;
  maxTokens?: number;
  temperature?: number;
  context?: { posts?: Array<{ id: string; title: string; category: string; url: string; snippet?: string }> };
}

interface GeneratePayload {
  action: 'generate';
  prompt?: string;
  tone?: string;
  systemPrompt?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function callDeepSeek(
  messages: ChatMessage[],
  temperature: number,
  maxTokens?: number,
): Promise<string> {
  const apiKey = Deno.env.get('DEEPSEEK_API_KEY');
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is not configured for this Edge Function.');
  }
  const model = Deno.env.get('DEEPSEEK_MODEL') || DEFAULT_MODEL;
  // Respect DEEPSEEK_MAX_TOKENS env override; otherwise allow up to 32768 for
  // reasoner/flash/v4 models and 8192 for legacy deepseek-chat.
  const envCap = Number(Deno.env.get('DEEPSEEK_MAX_TOKENS'));
  const modelMaxCap =
    Number.isFinite(envCap) && envCap > 0
      ? envCap
      : model.includes('reasoner') || model.includes('flash') || model.includes('v4')
      ? 32768
      : 8192;

  const res = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      stream: false,
      ...(Number.isFinite(maxTokens) && Number(maxTokens) > 0
        ? { max_tokens: Math.min(Number(maxTokens), modelMaxCap) }
        : {}),
      response_format: { type: 'json_object' },
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`DeepSeek API error ${res.status}: ${detail.slice(0, 400)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('DeepSeek returned an empty completion.');
  }
  return content.trim();
}

function parseJsonAnswer(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    // Model occasionally wraps JSON in prose or fenced blocks; recover the object.
    const fenced = raw.match(/\{[\s\S]*\}/);
    if (fenced) {
      try {
        return JSON.parse(fenced[0]);
      } catch {
        /* ignore */
      }
    }
    return null;
  }
}

async function handleChat(payload: ChatPayload): Promise<Response> {
  const message = (payload.message || '').trim();
  if (!message) return json({ error: 'A message is required.' }, 400);

  const systemPrompt =
    payload.systemPrompt ||
    'You are Companion, a precise reading and knowledge tutor. Reference only the supplied Companion posts and never invent links.';

  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];

  for (const turn of (payload.history || []).slice(-8)) {
    if (turn?.content && (turn.role === 'user' || turn.role === 'assistant')) {
      messages.push({ role: turn.role, content: String(turn.content) });
    }
  }

  messages.push({ role: 'user', content: payload.prompt || message });

  const temp =
    typeof payload.temperature === 'number' && Number.isFinite(payload.temperature)
      ? Math.max(0, Math.min(1.2, payload.temperature))
      : 0.3;
  const raw = await callDeepSeek(messages, temp, payload.maxTokens);
  const parsed = parseJsonAnswer(raw);

  if (parsed && typeof parsed.answer === 'string') {
    return json({
      answer: parsed.answer,
      followUps: Array.isArray(parsed.followUps) ? parsed.followUps.slice(0, 3) : undefined,
    });
  }

  // Plain-text completion fallback.
  return json({ answer: raw, followUps: undefined });
}

async function handleGenerate(payload: GeneratePayload): Promise<Response> {
  const prompt = (payload.prompt || '').trim();
  if (!prompt) return json({ error: 'A prompt is required.' }, 400);

  const systemPrompt =
    payload.systemPrompt ||
    'You are an editorial writer for Companion. Return only valid JSON with title, content (Markdown), category, and tags.';

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Write an editorial knowledge article based on this brief:\n"${prompt}"\n\nDesired tone: ${payload.tone || 'Professional'}`,
    },
  ];

  const raw = await callDeepSeek(messages, 0.7);
  const parsed = parseJsonAnswer(raw);
  if (!parsed || typeof parsed.title !== 'string' || typeof parsed.content !== 'string') {
    return json({ error: 'The model did not return a valid article JSON payload.' }, 502);
  }

  return json({
    title: parsed.title,
    content: parsed.content,
    category: parsed.category,
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  try {
    const payload = await req.json();
    const action = payload?.action || (payload?.prompt ? 'generate' : 'chat');
    if (action === 'generate') {
      return await handleGenerate(payload as GeneratePayload);
    }
    if (action === 'code') {
      return await handleChat(payload as ChatPayload);
    }
    return await handleChat(payload as ChatPayload);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected AI error.' }, 502);
  }
});
