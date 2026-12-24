# Testing

| Suite | Command | Covers | Last result |
|---|---|---|---|
| Types, lint | `npm run typecheck`, `npm run lint` | All five packages | Clean |
| Core unit | `npm test` | Dates, formatting, translations, contrast, stream parsing | 12 passed |
| API unit | `npm test` | Routing, fallback, budget, adapters, recurrence, file safety | 29 passed |
| Mascot unit | `npm test` | Model has every clip and face shape, pictures exist, head turning, one-offs, keeping clear of controls | 6 passed |
| Integration | `npm run test:integration` | Real Postgres, Auth and Storage: every endpoint, RLS, approvals, quotas under load | 54 passed |
| Web browser | `npm run test:e2e -w @whsto/web` | 17 full journeys, including Arabic on a phone and the mascot in 3D | 17 passed |
| Phone screens | `npm run test:e2e -w @whsto/mobile` | 8 journeys, all Arabic pages and the mascot, in a phone-size browser limited to the Intl features of the phone engine | 8 passed |
| Phone bundles | `npm run bundle:check -w @whsto/mobile` | JavaScript for Android and iOS | Builds |

Results are from 24 December 2026.

## Before running

- Integration and browser tests need `npm run db:start`. They create users with random `@example.com` addresses in the local database.
- Browser tests need builds with local values in the environment files: `npm run build:web` and `npm run export:web -w @whsto/mobile`. Install the browser once with `npm install --no-save playwright && npx playwright install chromium`.
- Run one journey: `node apps/web/e2e/run.mjs memory`. Save failure screenshots with `SHOTS=<folder>`.
- Test servers you started yourself on ports 3000 and 4000: `E2E_RUNNING=1`.

## What the tests do not prove

- **Real AI providers.** All model answers are simulated or recorded. Quality, speed and exact provider behaviour are unknown until keys are added.
- **Real phones.** The phone app was driven through its web export. Camera, microphone, silence detection, secure storage, notifications, keyboard behaviour, native right-to-left and the formula view need a device.
- **The mascot's frame rate.** The test browsers draw 3D in software. Smoothness on a real graphics chip and battery use on phones were not measured.
- **Hosted email, push delivery and load.**

## Device checklist

Run on one Android phone and one iPhone, in Arabic and in English:

1. Install, sign up, close and reopen: still signed in.
2. Switch language: the app restarts once and mirrors.
3. Dictate; hold a voice conversation; mute; end.
4. Take a photo and ask about it. Upload a PDF with an Arabic name.
5. Ask for a formula and a table; scroll while the answer streams.
6. Set a reminder two minutes ahead, close the app, tap the notification.
7. Open a sheet with a text field: the keyboard does not cover it. In a task's sheet press Delete: the confirmation appears.
8. Turn on airplane mode: the offline notice appears and clears.
9. Try VoiceOver or TalkBack and the largest text size.
