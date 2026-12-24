# UI and UX guide

Tokens live in `packages/core/src/tokens.ts`. The web turns them into CSS variables and the phone reads them directly. Do not write color values in components.

## Identity

**The day arc** is the one memorable element: a horizon line showing how much of the day has passed, with tasks and reminders on it. The same line appears in onboarding, thinking, voice and empty states. The logo is a W drawn from two arcs with a gold sun above. Everything around it stays quiet.

| Token | Dark | Light | Use |
|---|---|---|---|
| `bg` | `#0B1026` | `#F4F5FC` | Midnight page |
| `surface`, `raised` | `#121938`, `#1B2450` | `#FFFFFF`, `#E8EBF9` | Panels, controls |
| `violet` | `#9384FF` | `#5A45DE` | Main action, progress |
| `blue` | `#5CAAFF` | `#1A66D2` | Links, items, speech |
| `gold` | `#E9C46A` | `#855C00` | Only "now" and "needs your decision" |

Text and background pairs meet WCAG AA contrast, checked by a unit test. Dark is the default; people can choose light or system.

## Type

IBM Plex Sans with IBM Plex Sans Arabic, designed as one family, and Plex Mono for code. Sizes: 13, 16, 18, 22, and 34 (28 on phones). Arabic is never letter-spaced or set in fake italics.

## Layout

- Phone: bottom bar with Home, Chats, Voice, Tasks and Menu. Dialogs are bottom sheets.
- Wide screens: sidebar with everything, and a reading column no wider than about 760 px.
- One primary button per screen. Touch targets are at least 42 px, and 46 px for main buttons.
- Lists use dividers. Panels are kept for things that need a decision or form one unit.

## Right to left

Use start and end, never left and right. Exceptions stay left to right: code, email addresses, passwords. The arc mirrors itself, so morning is on the right. Arrows that mean "back" or "forward" flip. On phones, changing between Arabic and a left-to-right language restarts the app, because the system sets direction at launch.

## States

Every screen that loads data has four: skeleton, content, empty with a next step, and error with a retry. Deleting asks for confirmation and names what is lost. Short confirmations are toasts; form errors stay beside the form.

## Motion

Motion explains a change: the arc fills, voice follows the microphone, a sheet rises. Durations are 140, 240 and 700 ms. Everything decorative stops when the system asks for reduced motion.

## Words

Plain, short, active. A button says what happens and keeps its name through the flow. Errors say what went wrong and what to do. Every string is in `packages/core/src/i18n`, and a test fails if a language misses one.

## Adding a language

1. Copy `en.ts`, translate, and register it in `i18n/index.ts` and `LOCALES`.
2. Add its speech codes in both `audio.ts` files.
3. Allow it in `handle_new_user` in a new migration.
