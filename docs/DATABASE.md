# Database

Postgres on Supabase. Migrations are in `supabase/migrations`; apply them with `npx supabase db push`, and rebuild a local copy with `npm run db:reset`. Never edit an applied migration.

| Migration | Contents |
|---|---|
| `…01_schema` | Tables, indexes, integrity triggers |
| `…02_security` | Grants, RLS policies, storage buckets |
| `…03_functions` | Quotas, action decisions, reminder claims, search, sessions |
| `…04_defaults` | AI catalog, limits, daily budget |

## Tables

| Table | Purpose | Client access |
|---|---|---|
| `profiles` | Name, photo, language, theme, time zone, switches | Read; update chosen columns |
| `conversations` | Chat list | Full, own rows |
| `messages` | Both sides, with status, model and sources | Read |
| `attachments`, `message_attachments` | Uploaded files and where they are used | Read |
| `memories`, `tasks`, `reminders`, `documents` | The user's own content | Full, own rows |
| `notifications` | In-app notices | Read; mark as read |
| `push_tokens` | Phones to notify | None |
| `action_proposals`, `action_approvals`, `action_logs` | Proposal, decision, audit trail | Read |
| `usage_records` | One row per model call: tokens, cost, latency, outcome | Read |
| `usage_limits`, `user_usage_limits`, `usage_counters` | Defaults, per-person overrides, current use | Read |
| `ai_providers`, `ai_model_catalog`, `app_settings` | Routing, prices, daily budget | None |

Users and sessions live in Supabase's `auth` schema.

## Integrity

- **Ownership twice.** RLS compares `user_id` with the token, and composite foreign keys `(id, user_id)` stop a row from pointing at another person's parent row.
- **Append-only audit.** Update and delete are revoked on `action_logs` and `action_approvals` even for the server. Rows go only when the account is deleted.
- **Quotas are atomic.** `consume_usage` locks the counters, so parallel requests cannot exceed a limit.
- **Reminders keep an anchor.** Repeats are computed from the first time in the user's zone, so "the 31st" and clock changes behave.
- **Account deletion** cascades to all personal rows. `usage_records` stay without an owner so the day's budget stays right.

## Common changes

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
