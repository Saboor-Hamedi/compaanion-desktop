import { GoogleGenAI, Type } from '@google/genai';
import {
  getCompanionAiEdgeFunctionName,
  isGeminiConfigured,
  isSupabaseConfigured,
  useSupabaseEdgeFunctions,
} from '../config/env.ts';
import { invokeSupabaseEdgeFunction } from '../db/supabase.ts';
import type { AIMode } from '../../src/types/index.ts';

function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error(
      'AI service is not configured yet. Configure Supabase Edge Function or GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const MODE_INSTRUCTIONS: Record<AIMode, string> = {
  ask: 'You are Companion, an erudite, clear, and concise reading & knowledge tutor. Answer thoughtfully in clean Markdown with short headings or bullet points when helpful.',
  summarize:
    'You are Companion, an editorial synthesizer. Summarize the user text or topic into a crisp thesis followed by 3–5 bullet takeaways and one reflection question.',
  explain:
    'You are Companion, a master teacher. Explain the concept from first principles using a concrete analogy, a step-by-step breakdown, and a brief real-world application.',
  quiz:
    'You are Companion, an active-recall coach. Create 3 thoughtful multiple-choice or short-answer quiz questions on the user topic, followed by a clearly separated Answer Key with concise explanations.',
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

export async function runAiTutorChat(params: {
  message: string;
  mode: AIMode;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ answer: string; followUps: string[] }> {
  // Prefer user's Companion DeepSeek AI Supabase Edge Function when Supabase is connected
  if (isSupabaseConfigured() && useSupabaseEdgeFunctions()) {
    const fnName = getCompanionAiEdgeFunctionName();
    const { data, error } = await invokeSupabaseEdgeFunction<{
      answer?: string;
      reply?: string;
      content?: string;
      followUps?: string[];
      choices?: Array<{ message?: { content?: string } }>;
    }>(fnName, {
      action: 'chat',
      message: params.message,
      mode: params.mode,
      history: params.history || [],
    });

    if (!error && data) {
      const answer = String(
        data.answer ||
          data.reply ||
          data.content ||
          data.choices?.[0]?.message?.content ||
          ''
      ).trim();
      if (answer) {
        const followUps =
          Array.isArray(data.followUps) && data.followUps.length > 0
            ? data.followUps.slice(0, 3).map(String)
            : buildDefaultFollowUps(params.mode);
        return { answer, followUps };
      }
    }
    if (error && !isGeminiConfigured()) {
      throw new Error(error);
    }
  }

  const ai = getGeminiClient();
  const historyTranscript = (params.history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Reader' : 'Companion'}: ${m.content}`)
    .join('\n\n');

  const prompt = historyTranscript
    ? `Previous conversation:\n${historyTranscript}\n\nCurrent reader request:\n${params.message}`
    : params.message;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: `${MODE_INSTRUCTIONS[params.mode]} Respond in the same language as the reader's prompt. Return clean JSON with an "answer" markdown string and 3 short "followUps" strings.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'The helpful Markdown answer to the reader.',
          },
          followUps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Three brief, clickable follow-up questions the reader might ask next.',
          },
        },
        required: ['answer', 'followUps'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI tutor returned an empty response. Please try again.');
  }

  try {
    const parsed = JSON.parse(rawText) as { answer?: string; followUps?: string[] };
    const answer = String(parsed.answer || '').trim();
    if (!answer) {
      throw new Error('Empty answer payload');
    }
    const followUps =
      Array.isArray(parsed.followUps) && parsed.followUps.length > 0
        ? parsed.followUps.slice(0, 3).map((s) => String(s).trim()).filter(Boolean)
        : buildDefaultFollowUps(params.mode);
    return { answer, followUps };
  } catch {
    return {
      answer: rawText,
      followUps: buildDefaultFollowUps(params.mode),
    };
  }
}

export async function generateArticleDraft(params: {
  prompt: string;
  tone: string;
}): Promise<{ title: string; content: string; category: string; tags: string[] }> {
  if (isSupabaseConfigured() && useSupabaseEdgeFunctions()) {
    const fnName = getCompanionAiEdgeFunctionName();
    const { data, error } = await invokeSupabaseEdgeFunction<{
      title?: string;
      content?: string;
      category?: string;
      tags?: string[];
    }>(fnName, {
      action: 'generate',
      prompt: params.prompt,
      tone: params.tone,
    });
    if (!error && data?.title && data?.content) {
      return {
        title: String(data.title).trim(),
        content: String(data.content).trim(),
        category: String(data.category || 'Study Notes'),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : ['#Companion'],
      };
    }
    if (error && !isGeminiConfigured()) {
      throw new Error(error);
    }
  }

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Write an editorial knowledge article based on this brief:\n"${params.prompt}"\n\nDesired tone: ${params.tone}`,
    config: {
      systemInstruction:
        'You are an editorial writer for Companion, an AI reading & knowledge platform. Return structured JSON with a crisp human headline ("title"), rich Markdown body ("content" with 2-3 subheadings, clear paragraphs, a blockquote or bullet list, and 2-3 relevant hashtags at the end), a "category" strictly from ["Study Notes", "Discussion", "Question", "Resources", "Tips"], and 3 hashtag "tags". Write in the same language as the prompt.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Editorial headline without quotes.' },
          content: { type: Type.STRING, description: 'Well-structured Markdown article body.' },
          category: {
            type: Type.STRING,
            description: 'One of: Study Notes, Discussion, Question, Resources, Tips',
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Relevant hashtags starting with #.',
          },
        },
        required: ['title', 'content', 'category', 'tags'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('AI writer returned an empty draft.');
  }

  const parsed = JSON.parse(rawText) as {
    title?: string;
    content?: string;
    category?: string;
    tags?: string[];
  };
  const validCategories = ['Study Notes', 'Discussion', 'Question', 'Resources', 'Tips'];
  const category =
    parsed.category && validCategories.includes(parsed.category)
      ? parsed.category
      : 'Study Notes';

  return {
    title: String(parsed.title || 'Untitled Essay').replace(/^["']|["']$/g, '').trim(),
    content: String(parsed.content || '').trim(),
    category,
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5).map(String) : ['#Companion'],
  };
}
