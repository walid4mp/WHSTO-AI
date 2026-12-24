# Product requirements

**One AI. Infinite Possibilities.** WHSTO AI is a personal assistant for people who work and study in Arabic, English or French and want one place to ask, write, read documents and organize their day.

## Principles

1. **Nothing happens behind the user's back.** The assistant proposes; the user approves the exact details.
2. **No pretending.** A feature whose provider is not connected is hidden or says so. Answers never cite pages that were not retrieved.
3. **Arabic is a first language**, with mirrored layout, matching type and mixed-direction text.
4. **Free to use.** There are no payments. Daily and monthly limits keep it affordable to run.

## Scope of this version

| Area | What people can do |
|---|---|
| Account | Sign up with an emailed code, log in, reset password, change name, photo, email and password, see and end sessions, export data, delete account |
| Home | See today on the day arc, ask anything, start from suggestions, resume chats, see upcoming tasks and usage |
| Chat | Streamed answers with Markdown, code, tables and formulas; images, files, dictation, web search; stop, retry, regenerate, copy, listen, rename, search, delete |
| Voice | Turn-by-turn conversation with silence detection, mute, skip, end and transcript |
| Vision | Up to 8 images: describe, read text, analyze a document or chart, ask |
| Files | PDF, DOCX, XLSX, CSV, TXT, MD and images up to 20 MB: ask, summarize, key facts, report, extract tasks |
| Studio | 12 writing tools with audience, tone, length and language; edit and save |
| Search | A summary with numbered sources and dates |
| Tasks and reminders | Priorities, due dates, day/week views; one-off and repeating reminders in the user's time zone |
| Actions | Approve, edit or decline proposed tasks, reminders, memories and message drafts, with an audit log |
| Memory | Notes the user wrote or approved; edit, delete, clear, turn off |
| Usage | Used, left and reset times for messages, images, files, voice and searches |

## Not included

- Sending email or messages, and calendar access. The assistant writes drafts that the user copies.
- Image or video generation.
- Real-time (full-duplex) voice. Each turn is recorded, transcribed, answered and spoken.
- Offline use, teams, and payments.

## Success measures

`usage_records` holds task, model, tokens, cost, latency and outcome, never message content. It answers: how many people return in week two, what share of answers fail, how long they take, and what an active person costs per day. Action approval rate comes from `action_proposals`. There is no third-party analytics.
