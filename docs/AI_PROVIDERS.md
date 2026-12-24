# AI providers

Features ask the router (`apps/api/src/ai/router.ts`) for a capability. The table `ai_model_catalog` decides which model serves it, lowest `priority` first; the rest are fallbacks. Edits apply within a minute, without a deploy.

| Capability | First choice | Fallback |
|---|---|---|
| Text, images (`smart`) | `claude-opus-5-6` | `gpt-5.4` |
| Titles, extraction (`fast`) | `claude-haiku-5-5` | `gpt-5.4-mini` |
| Speech to text | `gpt-4o-mini-transcribe` | none |
| Text to speech | `gpt-4o-mini-tts` | the device's own voice |
| Finding passages in long files | `text-embedding-3-small` | keyword matching |
| Web search | Tavily | Claude's web search, through `claude-haiku-5-5` |

## Status

On 24 December 2026 the hosted API got real answers from Groq (chat, a proposed reminder, transcription), OpenRouter (chat), `gemini-3.5-flash-lite` (chat, an image, a proposed reminder, titles), and Tavily (search). `gemini-3.8-flash` was over capacity or silent on every try. **Anthropic and OpenAI have not been called for real.** The adapters follow the official SDKs and are tested with recorded responses and a simulator. Model names and prices, OpenAI's and Tavily's above all, must be checked against your account before launch: a wrong name makes the router fall back, and a wrong price makes the budget wrong.

## Free plans

| Key | Serves | Get it from |
|---|---|---|
| `GEMINI_API_KEY` | Text and images: `gemini-3.8-flash`, `gemini-3.5-flash-lite` (also covers for the first when it is full) | <https://aistudio.google.com/apikey> |
| `GROQ_API_KEY` | Speech to text: `whisper-large-v3-turbo`. Text: `openai/gpt-oss-120b`, short answers | <https://console.groq.com/keys> |
| `OPENROUTER_API_KEY` | Text and images: `openrouter/free` picks a free model | <https://openrouter.ai/keys> |

One is enough; with several, the next takes over when one runs out, returns an error or stays silent for 12 seconds. A model that failed is tried last for three minutes. Paid models come first when their keys are set.

- **Limits are per key, shared by everyone using the app**, and change without notice. They suit a trial, not a public launch.
- **Privacy:** on free plans the provider may use what is sent to improve its products. Read each provider's terms, tell your users, and move to a paid plan before handling private material.
- **Search:** Gemini's free plan has no Google Search. Use `TAVILY_API_KEY`.
- Keep billing off on the accounts behind these keys. The app records their cost as zero, so its budget would not stop a paid account.

## Keys

| Variable | Get it from |
|---|---|
| `ANTHROPIC_API_KEY` | <https://platform.claude.com> |
| `OPENAI_API_KEY` | <https://platform.openai.com> |
| `TAVILY_API_KEY` | <https://tavily.com> |

Keys live only in the API's environment. With only the Anthropic key, everything works except dictation and voice conversation. With only OpenAI, scanned PDFs cannot be read, and search needs Tavily.

`OPENAI_BASE_URL` points the OpenAI adapter at any compatible service. Change the catalog's model names to match.

## Claude specifics

- Opus 5.6 requires 30-day data retention on your Anthropic organization. With zero retention, set the catalog to `claude-opus-5-5`.
- If Claude's safety system declines a request, the API retries it on another Claude model (`fallbacks: "default"`). A final refusal is shown to the user and is not sent to another company.
- Prompt caching is on, so long chats cost less.

## Cost control

1. **Per person:** `usage_limits`, for example 60 messages a day.
2. **Everyone together:** `daily_budget_usd` in `app_settings`, $10 to begin with. At the limit, AI stops until midnight UTC. Calls already running may pass it slightly.
3. **At the provider:** set a spending limit there too.

The cheapest lever is the `smart` row. Moving it to `claude-sonnet-5-6` ($2 in, $10 out per million tokens) halves the main cost:

```sql
update ai_model_catalog
set model = 'claude-sonnet-5-6', input_usd_per_mtok = 2, output_usd_per_mtok = 10, cached_usd_per_mtok = 0.10
where provider_id = 'anthropic' and capability = 'text' and tier = 'smart';
```

## Adding a provider

1. Write `apps/api/src/ai/providers/<name>.ts` returning a `ProviderAdapter` (`ai/types.ts`). Implement only what it supports. Add tokens to `usage` as they arrive, honour `signal`, and throw `AiError` for known failures.
2. Add its key to `config.ts` and `.env.example`, and register it in `createAdapters`.
3. In a migration, insert a row in `ai_providers` and one per model in `ai_model_catalog`.
4. Add a unit test with a recorded response, as in `apps/api/test/unit/ai.test.ts`.

No feature code or client changes.

## Simulator

`AI_MOCK=true` replaces every provider. Answers say they are simulated, both apps show a banner, and the API refuses to start with it when `NODE_ENV=production`.
