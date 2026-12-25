# AI providers

Features ask the router (`apps/api/src/ai/router.ts`) for a capability. The table `ai_model_catalog` decides which model serves it, lowest `priority` first; the rest are fallbacks. Edits apply within a minute, without a deploy.

| Capability | First choice | Fallback |
|---|---|---|
| Text, images (`smart`) | `claude-opus-5-6` | `gpt-5.4` |
| Titles, extraction (`fast`) | `claude-haiku-5-5` | `gpt-5.4-mini` |
| Speech to text | `gpt-4o-mini-transcribe` | none |
| Text to speech | `gpt-4o-mini-tts` | `gemini-3.8-flash-tts` once approved, then the device's own voice |
| Finding passages in long files | `text-embedding-3-small` | keyword matching |
| Making films | none until approved | none |
| Making pictures | none until approved | FLUX.2 klein, FLUX.1 schnell (Cloudflare), GPT Image |
| Web search | Tavily | Claude's web search, through `claude-haiku-5-5` |

## Status

On 24 December 2026 the hosted API got real answers from Groq (chat, a proposed reminder, transcription), OpenRouter (chat), `gemini-3.5-flash-lite` (chat, an image, a proposed reminder, titles), and Tavily (search). `gemini-3.8-flash` was over capacity or silent on every try. **Anthropic and OpenAI have not been called for real.** The adapters follow the official SDKs and are tested with recorded responses and a simulator. Model names and prices, OpenAI's and Tavily's above all, must be checked against your account before launch: a wrong name makes the router fall back, and a wrong price makes the budget wrong.

## Choosing a model

- **Approval.** New models wait, switched off, until a super administrator approves them under **Administration > Models**. *Find new models* reads the provider's own list; it never switches anything on.
- **Modes.** `fast` uses the fast tier; the others prefer models marked as strong in that kind of work, only among models with the same billing.
- **Free stays free.** If the best working model is free, only free models are tried. Turning off *Allow paid models* removes paid ones everywhere.
- **Failures.** A model that fails is tried last for three minutes. A refusal is final and is not sent to another company.

## Pictures

Set `CLOUDFLARE_API_TOKEN` (permission *Workers AI: Read*) and `CLOUDFLARE_ACCOUNT_ID`, then approve and switch on a model. The Workers Free plan has a daily allowance; **on Workers Paid, use beyond it is charged**, so keep the account on the free plan. FLUX.2 klein also changes pictures. Removing a background needs an OpenAI image model, which is paid: enter its price from OpenAI's page first.

On 25 December 2026 this adapter made one real picture with `flux-2-klein-4b`: 1024 by 1024, 1.7 seconds, 104.2 neurons by Cloudflare's own count, so the free 10,000 a day are about 95 such pictures for everybody together. It ran from a development machine, not on the hosted API. **Changing a picture and FLUX.1 schnell have not been called for real.** When the allowance is used up, people see the general "didn't respond" message; the log has Cloudflare's reason.

Descriptions in Arabic and other scripts are translated to English first, because these models read English best.

## Videos

Slideshows, adverts and character scenes are made on the server with FFmpeg, which the Docker image installs. They need no model; an advert without a title asks a text model for its words. Where FFmpeg is missing, the apps hide videos.

`film` (from words) and `animate` (from a picture) use `gemini-omni-1.2-flash` with the `GEMINI_API_KEY` you already have, once approved. **It is paid: Google has no free plan for video.** Google announced about $0.07 a second at 720p; copy the exact output price per million tokens from its price page, or the budget will be wrong. **It has not been called for real.** The adapter follows the types in Google's package, but not every detail of a film request is described there, `duration` above all.

OpenAI's video service is left out because its own package says it closed in September 2026.

## Sound

Reading aloud, in the studio and in voice conversation, uses `gemini-3.8-flash-tts` with your `GEMINI_API_KEY` once approved. Articles list it as free on the free plan; Google's own page could not be opened from the build machine, and the free limits appear only in Google AI Studio. **It has not been called for real.** Google requires a paid plan for apps offered in the EEA, the UK and Switzerland. Without it, the apps speak with the device's own voice.

Subtitles need a Whisper model, such as Groq's, which is already approved. Asking it for times has not been tried on the real service. Cleaning, cutting and joining use FFmpeg only.

Voices are ready-made. Nothing here copies a person's voice.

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

`GITHUB_APP_CLIENT_ID` is optional and is not a secret. Create a GitHub App, turn on **Device Flow**, give it read access to Contents and read and write access to Pull requests, and copy its client ID. Without it, public repositories can still be read, within GitHub's limit of 60 requests an hour for the whole server.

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
