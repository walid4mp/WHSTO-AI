# Administration

Open **Administration** from the menu, on the web or the phone. What you see depends on your role; the server and the database both check it again.

## First owner

An operator names the first owner once, in the SQL editor, for an account that already exists and is confirmed. Nothing else about the account changes.

```sql
select public.bootstrap_platform_owner('<user id>');
```

Afterwards the owner gives roles under **Admin rights**. Everything done here is written to the **Audit trail**, which nobody can edit.

## Before opening to the public

1. **AI providers** and **AI models**: put keys in the server's environment, never in the app. Fetch the provider's list, test a model, then approve it. A paid model needs a price and is never used for a request that started on a free one.
2. **Limits and budget**: free allowances and the daily budget. **App settings**: which features are on, maintenance.
3. **Watermark**: corner, size and strength, with a preview. There is no switch to remove it, for any plan.
4. **Plans**, **Credits**, **Promotions**: prices are empty until you set them. Payments stay closed until a real test payment succeeded, see [PAYMENTS](PAYMENTS.md).

## Telling people things

| Need | Section | Who sees it |
|---|---|---|
| A short bar at the top of the app | Website content | Everybody, between two dates |
| A message in notifications and on phones | Messages to people | All, free, one plan, new, inactive or chosen people |
| Changed words in the app | Translations | Everybody, per language |

Mark a message as a **promotion** when it advertises something. It then reaches only people who switched on offers. Do not send advertising as news: that goes around their choice. The number of people is shown before sending, and a sent message cannot be taken back.

## Every day

- **Support**: answers arrive in the person's notifications.
- **Logs**: grouped faults, and whether FFmpeg and the reminder worker run.
- **Analytics** and **Storage**: counts only. No section shows anyone's chats, pictures or files.
