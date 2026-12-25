# Database

Postgres on Supabase. Migrations are in `supabase/migrations`; apply them with `npx supabase db push`, and rebuild a local copy with `npm run db:reset`. Never edit an applied migration.

| Migration | Contents |
|---|---|
| `…01_schema` | Tables, indexes, integrity triggers |
| `…02_security` | Grants, RLS policies, storage buckets |
| `…03_functions` | Quotas, action decisions, reminder claims, search, sessions |
| `…04_defaults` | AI catalog, limits, daily budget |
| `…05_free_providers`, `…06_gemini_lite_chat` | Gemini, Groq, OpenRouter |
| `…07_admin` | Roles, suspension, audit trail and the functions that change them |
| `…08_model_hub` | What each model is and costs, and who approved it |
| `…09_media` | Creations, their storage, image models |
| `…10_video` | Stills for videos, a video model |
| `…11_audio` | A free voice |

## Tables

| Table | Purpose | Client access |
|---|---|---|
| `profiles` | Name, photo, language, theme, time zone, switches, and `character` (outfit, voice, family) | Read; update chosen columns |
| `conversations` | Chat list | Full, own rows |
| `messages` | Both sides, with status, model and sources | Read |
| `attachments`, `message_attachments` | Uploaded files and where they are used | Read |
| `memories`, `tasks`, `reminders`, `documents` | The user's own content | Full, own rows |
| `notifications` | In-app notices. Those the app words itself have a `code` and `data`, and are read in the reader's current language | Read; mark as read |
| `push_tokens` | Phones to notify | None |
| `github_connections` | A connected GitHub account and its encrypted tokens | None |
| `action_proposals`, `action_approvals`, `action_logs` | Proposal, decision, audit trail | Read |
| `media` | Pictures, videos and sounds people made. The path of the unmarked original is hidden by a column grant | Read, own rows |
| `user_access`, `audit_logs` | Roles and suspensions; who changed what | None |
| `usage_records` | One row per model call: tokens, cost, latency, outcome | Read |
| `usage_limits`, `user_usage_limits`, `usage_counters` | Defaults, per-person overrides, current use | Read |
| `ai_providers`, `ai_model_catalog`, `app_settings` | Routing, prices, daily budget | None |
| `plans`, `plan_limits`, `credit_packs`, `credit_prices`, `offers`, `offer_uses` | What there is to have, and who used an offer | None |
| `support_tickets`, `support_messages` | Requests for help and answers | None |
| `text_overrides`, `announcements`, `campaigns` | Changed words, news, messages sent to people | None |
| `error_logs` | Server faults, grouped, without anyone's words | None |
| `subscriptions`, `credit_wallets`, `credit_entries`, `payments` | What each person has, and how they got it | None |

Users and sessions live in Supabase's `auth` schema.

## Integrity

- **Ownership twice.** RLS compares `user_id` with the token, and composite foreign keys `(id, user_id)` stop a row from pointing at another person's parent row.
- **Append-only audit.** Update and delete are revoked on `action_logs` and `action_approvals` even for the server. Rows go only when the account is deleted.
- **Quotas are atomic.** `consume_usage` locks the counters, so parallel requests cannot exceed a limit.
- **Credits are a ledger.** Only database functions move credits. Each move writes a row with the balance after it, and a check stops a balance below zero. The server's own key cannot write these tables directly.
- **Notices are written by triggers**, in the same transaction as what they tell about: a creation that took over 8 seconds or failed, credits, plans, an answer from support, a changed password or email. `claim_pushes` hands each to one server once. `notice_expiry` warns 3 days before a plan ends and tells when it ended, once each.
- **Consent decides who a promotion reaches.** `campaign_people` leaves out everyone whose `notify_promos` is off, which is how accounts start. `promos_agreed_at` records the moment of the yes and only a trigger sets it.
- **Reminders keep an anchor.** Repeats are computed from the first time in the user's zone, so "the 31st" and clock changes behave.
- **Account deletion** cascades to all personal rows. `usage_records` stay without an owner so the day's budget stays right.

## Roles

`user`, `support`, `moderator`, `admin`, `super_admin`, `platform_owner`. Nobody can change themselves or somebody of their own rank, and only an owner can name an owner. The first owner is named once, by an operator, in the SQL editor:

```sql
select public.bootstrap_platform_owner('<user id>');
```

It takes the id of an existing confirmed account, changes nothing else about it, writes an audit entry, and refuses to run again.

## Common changes

Limits, the budget and models are changed in the app under **Administration**, which keeps a trail. The same by hand:

```sql
-- Give one person a higher limit
insert into user_usage_limits (user_id, kind, daily, monthly) values ('<uuid>', 'message', 200, 3000)
on conflict (user_id, kind) do update set daily = excluded.daily, monthly = excluded.monthly;

-- Change the shared daily AI budget, in US dollars
update app_settings set value = '25' where key = 'daily_budget_usd';

-- Cost and failures by model, last 7 days
select provider, model, status, count(*), round(sum(cost_usd), 2) as usd, round(avg(latency_ms)) as ms
from usage_records where created_at > now() - interval '7 days' group by 1, 2, 3 order by usd desc;
```
