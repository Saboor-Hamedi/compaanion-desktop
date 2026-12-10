/**
 * @file server/services/ai.ts
 * DeepSeek Edge Function client for Companion AI: retrieval planning, Tutor
 * chat, editorial draft writing, and interactive HTML/CSS/JS code generation.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import {
  getCompanionAiEdgeFunctionName,
  isSupabaseConfigured,
  useSupabaseEdgeFunctions,
} from '../config/env.ts';
import { invokeSupabaseEdgeFunction } from '../db/supabase.ts';
import type { AIMode } from '../../src/types/index.ts';
export {
  runCodeStudioAgent as generateInteractiveCode,
  streamCodeStudioAgent,
  type CodeAgentRequest,
  type CodeAgentResult,
  type CodeAgentStreamEvent,
} from './codeAgent.ts';

/**
 * Companion AI is powered exclusively by the user's DeepSeek Supabase Edge
 * Function (`companion-deepseek-ai`). There is no Gemini provider and no
 * template fallback: if the agent is unreachable the request fails loudly so
 * the UI can surface a real error instead of fake content.
 */

const MODE_INSTRUCTIONS: Record<AIMode, string> = {
  ask: 'Answer clearly and concisely in clean Markdown. Use short headings or bullet points when helpful.',
  summarize:
    'Summarize into a crisp thesis, then 3–5 bullet takeaways, then one reflection question.',
  explain:
    'Explain from first principles with a concrete analogy, a step-by-step breakdown, and a brief real-world application.',
  quiz:
    'Create 3 thoughtful questions (multiple-choice or short-answer) followed by a clearly separated answer key with concise explanations.',
};

function buildDefaultFollowUps(mode: AIMode): string[] {
  switch (mode) {
    case 'summarize':
      return [
        'Give me a 1-sentence executive summary',
        'Quiz me on these key points',
        'What are common misconceptions here?',
      ];
    case 'explain':
      return [
        'Walk through a concrete example',
        'How does this apply in practice?',
        'Test my understanding with 3 questions',
      ];
    case 'quiz':
      return [
        'Give me 3 harder follow-up questions',
        'Explain the trickiest concept in depth',
        'Summarize what I should review next',
      ];
    default:
      return [
        'Explain the core principle more deeply',
        'Summarize the main takeaways',
        'Quiz me on this topic',
      ];
  }
}

export interface RagPostContext {
  id: string;
  title: string;
  category: string;
  price: number;
  tags: string[];
  snippet: string;
  /** Absolute, clickable link the tutor can cite inline. */
  url: string;
}

function getPublicBaseUrl(): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && configured !== 'MY_APP_URL') return configured;
  return 'http://localhost:3000';
}

/** Hard caps that keep each turn cheap in tokens. */
const MAX_CONTEXT_POSTS = 3;
const MAX_SNIPPET_CHARS = 140;
const MAX_HISTORY_MESSAGES = 4;
const MAX_HISTORY_CHARS = 300;
const MAX_ANSWER_TOKENS = 700;

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Builds the retrieval context block injected into the prompt so the tutor
 * answers *grounded in real Companion posts* and cites each one with a
 * clickable link. Only public catalogue metadata is sent — no user data.
 * Deliberately compact: top posts only, short excerpts.
 */
function buildRagContext(posts: RagPostContext[]): string {
  const compact = posts.slice(0, MAX_CONTEXT_POSTS);
  if (compact.length === 0) {
    return 'No matching Companion posts found. Answer from general knowledge and say the archive has no matching reading; never invent links.';
  }
  const lines = compact.map((p, i) => {
    const priceLabel = p.price > 0 ? `$${p.price.toFixed(2)}` : 'Free';
    return `${i + 1}. "${p.title}" — ${p.category} (${priceLabel})\n${p.url}\n${truncate(p.snippet, MAX_SNIPPET_CHARS)}`;
  });
  return `Archive matches (${compact.length}). Cite at most 2, using these exact URLs:\n\n${lines.join('\n\n')}`;
}

/** Keeps only the last few short turns so history never balloons the prompt. */
function compactHistory(
  history?: Array<{ role: 'user' | 'assistant'; content: string }>,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return (history || [])
    .filter((m) => m && m.content)
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({ role: m.role, content: truncate(m.content, MAX_HISTORY_CHARS) }));
}

function buildSystemPrompt(mode: AIMode): string {
  return [
    'You are Companion, a precise reading and knowledge tutor.',
    'Never invent facts, posts, or links.',
    'Only cite Companion posts supplied in ARCHIVE CONTEXT; if none apply, say so plainly.',
    'Be concise: lead with the answer, stay under ~180 words unless asked for depth.',
    'Use clean Markdown.',
    `Mode: ${mode}. ${MODE_INSTRUCTIONS[mode]}`,
  ].join(' ');
}

function buildUserPrompt(params: {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  posts: RagPostContext[];
}): string {
  const historyTranscript = compactHistory(params.history)
    .map((m) => `${m.role === 'user' ? 'Reader' : 'Companion'}: ${m.content}`)
    .join('\n');

  return [
    historyTranscript ? `HISTORY:\n${historyTranscript}` : '',
    `ARCHIVE CONTEXT:\n${buildRagContext(params.posts)}`,
    `READER REQUEST:\n${truncate(params.message, 1200)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function ensureDeepSeekConfigured(): void {
  if (!isSupabaseConfigured() || !useSupabaseEdgeFunctions()) {
    throw new Error(
      'Companion AI is not configured. Set the Supabase URL and service-role key in .env so the companion-deepseek-ai Edge Function can be reached.',
    );
  }
}

async function callDeepSeekAgent<T>(
  fnName: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await invokeSupabaseEdgeFunction<T>(fnName, payload);
  if (error) {
    throw new Error(`DeepSeek agent "${fnName}" failed: ${error}`);
  }
  if (!data) {
    throw new Error(`DeepSeek agent "${fnName}" returned an empty response.`);
  }
  return data;
}

function extractAnswer(data: {
  answer?: string;
  reply?: string;
  content?: string;
  choices?: Array<{ message?: { content?: string } }>;
}): string {
  return String(
    data.answer || data.reply || data.content || data.choices?.[0]?.message?.content || '',
  ).trim();
}

// ---------------- Retrieval planning (token-cheap) ----------------

const PLAN_TTL_MS = 30 * 60 * 1000;
const PLAN_CACHE_LIMIT = 200;
const planCache = new Map<string, { query: string; needsArchive: boolean; at: number }>();

const QUERY_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'to', 'of', 'in', 'on', 'at', 'for', 'with',
  'about', 'by', 'from', 'and', 'or', 'but', 'how', 'what', 'why', 'when', 'where', 'who',
  'can', 'could', 'would', 'should', 'me', 'my', 'you', 'your', 'we', 'tell', 'show', 'give',
  'find', 'search', 'please', 'help', 'any', 'some', 'this', 'that', 'these', 'those', 'do',
  'does', 'did', 'i', 'it', 'be', 'have', 'has', 'want', 'need', 'know', 'explain', 'summarize',
]);

/** Zero-cost local keyword extraction used as the planner fallback. */
function localSearchQuery(message: string): string {
  return Array.from(
    new Set(
      message
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !QUERY_STOPWORDS.has(w)),
    ),
  )
    .slice(0, 6)
    .join(' ');
}

function parseLooseJson(raw: string): Record<string, unknown> | null {
  const attempt = (text: string) => {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  return attempt(raw) ?? attempt(raw.match(/\{[\s\S]*\}/)?.[0] ?? '');
}

export interface RetrievalPlan {
  /** Short search query the agent wrote for the archive lookup. */
  query: string;
  /** False when the question is conversational and needs no archive lookup. */
  needsArchive: boolean;
  /** True when served from the in-memory cache (no model call was made). */
  cached: boolean;
}

/**
 * One tiny model call that turns a natural question into a compact search
 * query + whether the archive is needed at all. Cached per normalized message
 * so repeat questions cost zero tokens. Falls back to free local keyword
 * extraction if the agent is unavailable or replies with junk.
 */
export async function planRetrieval(message: string): Promise<RetrievalPlan> {
  const cacheKey = truncate(message, 200).toLowerCase();
  const cached = planCache.get(cacheKey);
  if (cached && Date.now() - cached.at < PLAN_TTL_MS) {
    return { query: cached.query, needsArchive: cached.needsArchive, cached: true };
  }

  const fallback: RetrievalPlan = {
    query: localSearchQuery(message),
    needsArchive: true,
    cached: false,
  };

  if (!isSupabaseConfigured() || !useSupabaseEdgeFunctions()) {
    return fallback;
  }

  try {
    const data = await callDeepSeekAgent<{ answer?: string; reply?: string }>(
      getCompanionAiEdgeFunctionName(),
      {
        action: 'chat',
        mode: 'plan',
        history: [],
        maxTokens: 80,
        message:
          'Rewrite the reader request as a SHORT keywords-only search query for a post archive ' +
          '(2-6 words, no quotes, no punctuation). Also decide if an archive lookup is useful. ' +
          'Reply with JSON only: {"query":"...","needsArchive":true|false}\n\n' +
          `Reader request: ${truncate(message, 500)}`,
      },
    );

    const reply = extractAnswer(data as { answer?: string });
    const parsed = parseLooseJson(reply);
    const query =
      typeof parsed?.query === 'string' && parsed.query.trim()
        ? truncate(String(parsed.query), 80)
        : '';
    const needsArchive =
      typeof parsed?.needsArchive === 'boolean' ? parsed.needsArchive : true;

    const plan: RetrievalPlan = {
      query: query || fallback.query,
      needsArchive,
      cached: false,
    };

    if (planCache.size >= PLAN_CACHE_LIMIT) {
      const oldest = planCache.keys().next().value;
      if (oldest) planCache.delete(oldest);
    }
    planCache.set(cacheKey, { query: plan.query, needsArchive, at: Date.now() });
    return plan;
  } catch {
    return fallback;
  }
}

export async function runAiTutorChat(params: {
  message: string;
  mode: AIMode;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  posts?: RagPostContext[];
}): Promise<{ answer: string; followUps: string[] }> {
  ensureDeepSeekConfigured();
  const fnName = getCompanionAiEdgeFunctionName();

  const groundedPrompt = buildUserPrompt({
    message: params.message,
    history: params.history,
    posts: params.posts || [],
  });

  const data = await callDeepSeekAgent<{
    answer?: string;
    reply?: string;
    content?: string;
    followUps?: string[];
    choices?: Array<{ message?: { content?: string } }>;
  }>(fnName, {
    action: 'chat',
    // `message` carries the grounded prompt (context + request) because the
    // deployed function reads `message`; `prompt`/`context` are also sent for
    // newer versions that support structured fields.
    message: groundedPrompt,
    mode: params.mode,
    history: compactHistory(params.history),
    systemPrompt: buildSystemPrompt(params.mode),
    prompt: groundedPrompt,
    maxTokens: MAX_ANSWER_TOKENS,
    context: {
      posts: (params.posts || []).map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        url: p.url,
        snippet: p.snippet,
      })),
    },
  });

  const answer = extractAnswer(data);
  if (!answer) {
    throw new Error('The DeepSeek agent returned an empty answer. Please try again.');
  }

  const followUps =
    Array.isArray(data.followUps) && data.followUps.length > 0
      ? data.followUps.slice(0, 3).map(String)
      : buildDefaultFollowUps(params.mode);

  return { answer, followUps };
}

export async function generateArticleDraft(params: {
  prompt: string;
  tone: string;
  currentTitle?: string;
  currentContent?: string;
  codeSummary?: string;
}): Promise<{
  title: string;
  content: string;
  category: string;
  tags: string[];
  tools: string[];
}> {
  // Fast deterministic `clear` tool when the user explicitly asks to clear the post.
  if (/^\s*(clear|reset|empty|wipe)(\s+(the\s+)?(post|draft|editor|all|everything))?\s*$/i.test(params.prompt)) {
    return {
      title: '',
      content: '',
      category: 'Study Notes',
      tags: [],
      tools: ['clear post title & body'],
    };
  }

  ensureDeepSeekConfigured();
  const fnName = getCompanionAiEdgeFunctionName();

  const hasDraft = Boolean(params.currentTitle?.trim() || params.currentContent?.trim());
  const codeBlock = params.codeSummary?.trim()
    ? `\n\nATTACHED CODE STUDIO PROJECT (for context):\n${params.codeSummary.slice(0, 1600)}`
    : '';
  const fullPrompt = hasDraft
    ? `CURRENT DRAFT TITLE: ${params.currentTitle || '(untitled)'}\nCURRENT DRAFT BODY:\n${(params.currentContent || '').slice(0, 8000)}${codeBlock}\n\nEDIT REQUEST: ${params.prompt}\n\nRead the current draft carefully and apply the requested edits while preserving the author's voice.`
    : `${params.prompt}${codeBlock}`;

  const data = await callDeepSeekAgent<{
    title?: string;
    content?: string;
    category?: string;
    tags?: string[];
  }>(fnName, {
    action: 'generate',
    prompt: fullPrompt,
    tone: params.tone,
    systemPrompt:
      'You are an expert editorial agent for Companion with read, write, update, and clear awareness. Return structured JSON with a crisp headline ("title"), rich Markdown body ("content" with clear subheadings, clean paragraphs, and 2-3 relevant hashtags at the end), a "category" strictly from ["Study Notes", "Discussion", "Question", "Resources", "Tips"], and 3 hashtag "tags". If a CURRENT DRAFT or CODE STUDIO PROJECT is provided, use that full context accurately. Write in the same language as the prompt. Return ONLY valid JSON.',
  });

  if (!data.title || !data.content) {
    throw new Error('The DeepSeek agent returned an incomplete draft.');
  }

  const validCategories = ['Study Notes', 'Discussion', 'Question', 'Resources', 'Tips'];
  const category =
    data.category && validCategories.includes(data.category) ? data.category : 'Study Notes';

  const tools = [
    ...(hasDraft ? ['read current draft'] : []),
    ...(params.codeSummary?.trim() ? ['read Code Studio context'] : []),
    hasDraft ? 'update post draft' : 'write new post draft',
  ];

  return {
    title: String(data.title).replace(/^["']|["']$/g, '').trim(),
    content: String(data.content).trim(),
    category,
    tags: Array.isArray(data.tags) ? data.tags.slice(0, 5).map(String) : ['#Companion'],
    tools,
  };
}

export { getPublicBaseUrl };
