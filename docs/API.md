# API

Base path `/v1`. Send `Authorization: Bearer <Supabase access token>` on everything except `/health` and `/v1/capabilities`. Request schemas are in `packages/core/src/schemas.ts`, response types in `types.ts`.

Errors look like `{ "error": { "code": "usage_limit", "details": {} } }`. Codes are stable; clients translate them.

| Status | Codes |
|---|---|
| 400 | `validation`, `image_small`, `no_sound`, `no_speech` |
| 401, 403 | `unauthorized`, `password`, `forbidden` (role too low), `suspended` |
| 404, 409, 410 | `not_found`, `github_not_found`, `github_not_connected`, `duplicate`, `action_changed`, `action_already_decided`, `action_expired`, `last_owner`, `media_not_ready` |
| 413, 415, 422 | `file_size`, `image_size`, `file_type`; `page_unreadable`, `file_unreadable` |
| 429 | `usage_limit` (daily or monthly), `rate_limited` (too fast), `media_busy` (three already running) |
| 403, 404, 409, 413 | `plan_needed`, `storage_full`, `offer_unknown`, `offer_used`, `offer_ended`, `offer_not_for_you`, `offer_at_checkout`, `payments_closed`, `payments_untested` |
| 502, 503 | `github_failed`, `github_limit`, `github_unavailable`, `ai_failed`, `ai_refused`, `ai_unavailable`, `budget` |

## Endpoints

| Method and path | Purpose |
|---|---|
| `GET /health` | Liveness |
| `GET /v1/capabilities` | Which AI features are connected; `mock` when simulated |
| `GET, PATCH, DELETE /me` | Profile; delete needs the password |
| `POST, DELETE /me/avatar` | Photo, 5 MB |
| `GET /me/sessions`, `DELETE /me/sessions/:id` | Signed-in devices |
| `GET /me/export` | Everything stored about the user, as JSON |
| `GET /conversations?q=&before=` | List or search |
| `GET /conversations/:id/messages?before=` | Messages, newest page first |
| `PATCH, DELETE /conversations/:id` | Rename, delete |
| `POST /conversations/:id/tasks` | Propose tasks and dates found in a chat |
| `POST /chat` | Send or regenerate; event stream |
| `GET, POST /files`, `DELETE /files/:id` | List, upload one file as multipart `file`, delete |
| `GET /files/:id/url` | Short-lived link |
| `POST /files/:id/tasks` | Propose tasks found in a file |
| `GET, POST /{tasks,reminders,memories,documents}` | List, create |
| `PATCH, DELETE /{…}/:id` | Change, delete |
| `DELETE /memories` | Clear all |
| `GET /actions?status=pending\|decided`, `PATCH /actions/:id` | List, edit |
| `POST /actions/:id/decision` | `{ decision, payload_hash }` |
| `GET /actions/:id/logs` | Audit log |
| `POST /studio` | Event stream |
| `POST /search` | Event stream. `depth` is `fast` (one search) or `deep` (plans, reads, compares, checks; up to 6 searches, each counted). `period`, and up to 5 `attachment_ids`. A fast question that names pages or files reads only those |
| `GET, DELETE /github` | Whether accounts can be connected, and the connected one; disconnect |
| `POST /github/connect`, `POST /github/finish` | A code to type on github.com; ask again until `state` is not `waiting` |
| `POST /voice/transcribe` | Multipart `audio`, 10 MB |
| `POST /voice/speak` | Audio for up to 4,000 characters, in the voice, pitch and speed of the user's settings. `who` reads as a relative, `mood` as a feeling |
| `POST /character/family-talk` | A short conversation of the virtual family about a `topic`. Costs one message. Every speaker and movement comes from the fixed list |
| `GET /notifications`, `POST /notifications/read` | In-app notices |
| `POST, DELETE /push-tokens` | Register or forget a phone |
| `GET /media?kind=image\|video\|audio`, `GET /media/:id` | Creations with their state and a private link to the marked file |
| `POST /media/images` | `generate`, `edit`, `variation`, `background`, `enlarge`. Answers 202; ask again until `status` is not `running` |
| `POST /media/videos` | `montage` and `advert` (up to 10 clips), `character` (one of the 25 movements), and with a video model `animate` and `film`. 720p MP4 in 9:16, 16:9 or 1:1. Answers 202 |
| `POST /media/audio` | `narrate`, `clean`, `trim`, `join`, `subtitles` (an SRT file). Answers 202 |
| `POST /media/audio/upload` | Add a sound file, 25 MB and 30 minutes, multipart `file` |
| `GET /media/:id/link?purpose=download\|share` | A link that saves, or one that works for 7 days |
| `DELETE /media/:id` | Delete both copies |
| `GET /usage` | Limits, use, reset times and totals |
| `GET /billing` | Plan, plans, credits, storage, offers, and whether paying is open |
| `GET, PATCH /billing/credits` | Credit history; whether credits are used past a limit |
| `POST /billing/redeem` | Take an offer by `code` or `offer_id` |
| `POST /billing/subscriptions/:id/end` | End one's own plan |
| `POST /billing/quote`, `POST /billing/checkout` | The price of a plan or pack; an order and the provider's page |
| `GET /billing/payments`, `POST /billing/payments/:id/check` | Payments; ask the provider again about one |
| `GET /me/summary` | Counts of what the person made, storage used, connected accounts |
| `GET /app` | What is switched on, news, maintenance and changed words. No session |
| `GET, POST /support`, `GET /support/:id`, `POST /support/:id/messages`, `…/close` | Requests for help, at most five open |
| `POST /payments/:provider` | The provider's signed message. No session |

`POST /chat` also takes `mode`: `balanced`, `fast`, `smart`, `research`, `creative` or `coding`. The model gets reading tools only when there is something to read: `read_page` for addresses the user wrote or a search found, `ask_table` for attached CSV and Excel files, and `github_*` for repositories whose address the user wrote.

When a picture model is on, the `images` switch is on and the message is not spoken, the model also gets `create_image`: at most two pictures per message. The picture goes through the same work as `POST /media/images` (allowance `create`, watermark, private storage). The stream sends `{"type":"creation","creation":{"id","prompt","status"}}` at once, the picture is finished in the background, and the app follows `GET /media/:id`. Messages list theirs in `creations`; the link is the message id in the picture's `options.message_id`, so no table changed.

### Administration

Each needs a role (`NEEDS` in `packages/core/src/admin.ts`). The database checks the role again and writes the audit entry in the same transaction.

| Method and path | Purpose | Lowest role |
|---|---|---|
| `GET /admin/overview` | Use, cost and models | support |
| `GET /admin/users?q=&role=`, `GET /admin/users/:id` | People and their limits | support |
| `POST /admin/users/:id/suspension` | Suspend or restore | moderator |
| `POST /admin/users/:id/limits`, `GET, POST /admin/limits` | Limits | admin |
| `GET /admin/models`, `PATCH /admin/models/:id` | Model hub. Approval and paid models need super_admin | admin |
| `POST /admin/models/:id/test`, `POST /admin/providers/:id/models` | Ask a model one word; fetch the provider's list | admin |
| `GET /admin/audit` | Audit trail | admin |
| `POST /admin/users/:id/plan`, `…/credits`, `…/end` | Give a plan or credits, take credits, end a plan. Not to oneself, except the owner | admin |
| `GET /admin/billing`, `POST /admin/plans/:id`, `/admin/packs`, `/admin/credit-prices`, `/admin/offers`, `PATCH /admin/offers/:id` | Plans, packs, prices and offers | super_admin |
| `GET /admin/payments`, `POST /admin/payments/:id/refund` | Payments; record a refund | super_admin |
| `GET /admin/support`, `GET, POST /admin/support/:id` | Requests for help; answer or close | support |
| `GET /admin/analytics?days=` | Counts of use, never anyone's words or pictures | support |
| `GET /admin/storage`, `/admin/faults`, `/admin/security` | Space, server faults, state of protection | admin |
| `GET, POST /admin/texts`, `/admin/announcements`, `POST, DELETE /admin/announcements/:id` | Words of the app; news bar | admin |
| `GET, POST /admin/campaigns`, `POST /admin/campaigns/reach` | Messages to chosen people, and how many they would reach | admin |
| `POST /admin/watermark/preview` | The mark as it would be drawn | super_admin |
| `POST /admin/users/:id/role`, `PATCH /admin/providers/:id`, `POST /admin/settings` | Roles, providers, budget | super_admin |

A multipart upload may send a text field `name` before the file. It replaces the file name, for clients that cannot send one in the header.

Lists return `{ items, next }`. Pass `next` as `before` to get the following page; `null` means the end.

## Event streams

Each event is `data: <json>` with a `type`:

| Type | Meaning |
|---|---|
| `start` | Conversation and message ids (chat only) |
| `delta` | More answer text |
| `tool` | The model started using a tool, by name |
| `sources` | The full source list so far. At the end each has `cited` |
| `step` | Where a search is: `plan`, `search`, `read`, `write`, `check`, with its searches or pages |
| `check` | After deep research: how many claims cite a source, and the doubtful ones |
| `action` | A proposal to show |
| `title` | The conversation's new title |
| `done`, `error` | The end, with status or code |

The complete union is `StreamEvent` in `types.ts`. Closing the connection stops the model.

## Limits

600 requests a minute per signed-in person, and per address for everybody else; 20 a minute per user on AI routes; 5 in 5 minutes on export and account deletion.
