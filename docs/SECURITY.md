# Security

## What is protected, and how

| Threat | Protection |
|---|---|
| Reading another person's data | RLS on every table, composite foreign keys, private storage with short-lived links. Tested directly against the database |
| Forged ids or roles | The API takes the user from the verified token, never from the request |
| Stolen session | Tokens are checked with Supabase Auth, cached 30 seconds. Users can end sessions; changing a password ends the others. Phones keep the session in Keychain or Keystore |
| Leaked keys | Provider and Supabase secret keys exist only in the API. Logs hide authorization headers |
| Dangerous uploads | Type decided from content, 20 MB cap, zip-bomb check, isolated extraction with a time limit, random storage names |
| Injected scripts | Answers are rendered without raw HTML. The web uses a nonce-based Content Security Policy; remote images become links so they cannot leak chat text |
| Reaching inside the network through a web address | Only `http` and `https` on their usual ports, no names or passwords in the address. The IP address is checked at the moment of connecting, and again after every redirect. 4 MB, 10 seconds, limited unpacking |
| Leaking private words through an address or a repository | The model can open only addresses the user wrote or a search returned, exactly as they were written, and only repositories the user named |
| GitHub tokens | Encrypted with a key derived from the server's secret and bound to the user. No client can read the table. Comments need approval and are posted at most once |
| Running code | Code is read and written, never run |
| Prompt injection | Files, pages and search results are marked as data. The model has no direct power: its tools read or create proposals |
| Unwanted actions | Explicit approval bound to a hash of the details, single use, 7-day expiry, append-only log |
| Abuse of admin power | Roles live in a table no client can read. The API checks the role, then the database function checks it again and writes the audit entry in the same transaction. The trail cannot be edited |
| Losing the watermark | Drawn into the pixels, and every frame of a video, on the server for every plan and role; there is no switch. Originals sit in a bucket nothing links to. A determined person can still crop or repaint any picture |
| Surprise charges | Models wait for approval. A paid model needs a price. A request that starts on a free model never moves to a paid one |
| Fake or repeated payments | Signature, then the provider is asked server-side, then amount, currency and mode are compared with the order. Each payment gives once. Payments cannot open before a live test succeeded |
| Giving oneself plans or credits | Only through functions that check the role again and write the audit entry. Administrators cannot give to themselves; the owner can |
| Crafted videos | FFmpeg reads only local files, with a time limit, and only videos made here are accepted |
| Runaway cost | Atomic quotas, per-user rate limits, a shared daily budget |
| Password guessing, email flooding | Supabase Auth limits and code expiry |

## Privacy

- Message text is not written to logs or analytics.
- Memories are saved only when a user writes or approves one. Text that looks like a password, key or card number is refused when the assistant proposes it. This check is a safety net and cannot catch everything.
- Promotions go only to people who switched them on in Settings. The database enforces it, so an administrator cannot override it. Security notices and answers from support cannot be switched off.
- Users can export everything and delete the account, which also removes files.
- Messages, files and voice are sent to the AI providers you connect. The privacy policy must name them. When phone push is set up, the titles of reminders and notices pass through Expo, Google and Apple.

### How long things are kept

| What | Until |
|---|---|
| Chats, files, creations, memories, tasks | The person deletes them, or the account |
| Unmarked originals | The creation is deleted |
| Voice recordings sent to be written down | Not kept. They are in memory until the answer |
| Notices, requests for help, plans, credits | The account is deleted. All are in the export |
| Server faults | 30 days after they last happened. No words of anyone |
| Cost of model calls | Kept, without whose they were once the account is gone |
| Audit trail of administration | Kept, with account ids, so it stays complete |

## Known gaps

1. No two-factor sign-in and no CAPTCHA. Turn on Supabase's CAPTCHA before a public launch.
2. The web session is in browser storage, as is usual with Supabase. The CSP is the defence against script theft.
3. Rate limits are per API instance.
4. No independent penetration test has been done.
5. `npm audit` reports 10 advisories in production dependencies (6 moderate, 4 high), with no compatible fix available. All come through `react-native-svg` and Expo's build tools. The affected code parses CSS selectors or file patterns, and the app gives it only its own drawings and files.
6. A changed role or suspension can take up to 30 seconds to reach another API instance, because verified tokens are cached.
7. A deleted picture may stay reachable for up to an hour through a link already given out, from the storage service's cache.
8. A search query is written by the model, so words from a file or page can reach the search provider.

## Rotating a key

Create the new key, update the API's environment, restart, check `/v1/capabilities`, then revoke the old one. A new Supabase secret key also ends the GitHub connections; people connect again. After a leaked Supabase secret key, also review `usage_records` and Auth logs.

## Reporting

Add a security contact address here before launch.
