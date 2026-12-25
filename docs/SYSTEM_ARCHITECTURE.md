# System architecture

```mermaid
flowchart LR
  Web[Web: Next.js] --> API
  App[Phone: Expo] --> API
  Web -. sign-in .-> Auth
  App -. sign-in .-> Auth
  subgraph Supabase
    Auth[Auth]
    DB[(Postgres + RLS)]
    Files[Private storage]
  end
  API[API: Fastify] --> Auth
  API --> DB
  API --> Files
  API --> Router[AI router]
  Router --> Claude[Anthropic]
  Router --> OpenAI
  Router --> Tavily
  Worker[Reminder worker, inside the API] --> DB
  Worker --> Push[Expo push: FCM and APNs]
```

## Decisions

**A modular monolith.** One API process with a module per area (`apps/api/src/modules`). The reminder worker runs inside it and claims work with `for update skip locked`, so several instances are safe. A queue service would add cost without solving a present problem.

**Clients use Supabase only to sign in.** Everything else goes through the API, which validates input, applies limits and holds the provider keys. RLS still protects every table, because anyone can call Supabase directly with the public key.

**Two database identities.** Requests on a user's data run with that user's token, so RLS applies. The secret key is used only for rows users may not write: messages, uploads, approvals, usage and notifications.

**Logic lives once.** `packages/core` holds validation schemas, types, translations, design tokens, the API client and all data hooks. Web and phone differ only in how they draw and in device access.

**Node runs TypeScript directly.** The API has no build step. Use only erasable TypeScript syntax there.

## A chat message

1. The client sends `POST /v1/chat` with its own `request_id`. A retry with the same id cannot post twice.
2. The API checks the token with Supabase Auth, the ownership of attachments, then takes one message from the quota.
3. It saves the user's message and an empty answer, then opens a server-sent event stream.
4. History is trimmed to fit. Long documents contribute the passages that match the question.
5. The router picks a model and streams. `web_search` and the action tools run on the server; an action tool only creates a proposal.
6. The final text, sources and status are saved. If the client disconnects, the model call is cancelled and the partial answer is kept.
7. If the provider fails before writing anything, the next route is tried. If all fail, the message is given back to the quota.

## A search

`research/engine.ts`. A fast answer uses one search and its extracts. Deep research plans two to four searches, looks for gaps and searches again, reads the best pages, writes, then asks a model which claims the cited sources do not support. Results from all searches are merged by `rank.ts`: repeats and copies go, and closeness to the question, kind of site, date and agreement between searches decide the order. `citations.ts` removes any citation whose number has no source while the answer streams. The kind of a site is a rule about its address, not a judgement of the page.

## An action

`proposed → (edited) → approved → executed`, or `rejected`, `failed`, expired after 7 days. The database computes a hash of the details. An approval carries the hash the user saw, and `decide_action` refuses it if the details have changed. Decision, execution and log entries share one transaction. A GitHub comment cannot, so it is recorded as failed until GitHub confirms it, and is never sent twice.

## Files

Type is decided from content. Text, slides with their notes, and web pages are extracted in a worker thread with a 30-second limit and capped at 400,000 characters. A PDF without readable text, such as a scan, is sent as pages to a model that can read them, up to 10 MB.

## Failure behaviour

| Failure | Result |
|---|---|
| One AI provider down | Next route in the catalog |
| All down, or no key | A clear message; the feature hides where `capabilities` says it is unavailable |
| Daily budget reached | AI requests stop until midnight UTC; everything else works |
| Worker crash mid-reminder | Claim expires after 2 minutes; the retry cannot notify twice |
| Push service down | The in-app notification still exists |

## Limits to know

Rate limits and the 30-second session cache are per API instance. Before running many instances, move them to a shared store.
