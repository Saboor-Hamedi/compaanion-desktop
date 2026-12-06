# companion-deepseek-ai

Supabase Edge Function backing Companion's AI tutor (chat + article drafting).
DeepSeek only — there is no Gemini provider.

## Request shapes

```jsonc
// Chat (grounded RAG answers)
{
  "action": "chat",
  "message": "tell me about RAG",
  "mode": "ask",
  "history": [{ "role": "user", "content": "..." }],
  "systemPrompt": "...",          // built by the server
  "prompt": "...",                // message + RAG archive context
  "context": { "posts": [{ "id": "...", "title": "...", "category": "...", "url": "https://.../post/<id>", "snippet": "..." }] }
}
// -> { "answer": "markdown with [Title](url) citations", "followUps": ["..."] }

// Article draft
{ "action": "generate", "prompt": "brief", "tone": "Professional", "systemPrompt": "..." }
// -> { "title": "...", "content": "markdown", "category": "Study Notes", "tags": ["#..."] }
```

## Deploy

```bash
supabase secrets set DEEPSEEK_API_KEY=sk-... DEEPSEEK_MODEL=deepseek-chat --project-ref <ref>
supabase functions deploy companion-deepseek-ai --project-ref <ref>
```

The function name must match `COMPANION_DEEPSEEK_AI_FUNCTION` in `.env`
(default: `companion-deepseek-ai`).
