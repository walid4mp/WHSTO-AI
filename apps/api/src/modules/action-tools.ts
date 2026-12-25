import { DateTime } from 'luxon';
import { actionPayloads, PRIORITIES, RECURRENCES, type ActionProposal, type ActionType } from '@whsto/core';
import type { ToolSpec } from '../ai/types.ts';
import { ok, type Db } from '../db.ts';
import { AppError } from '../errors.ts';

const local = 'Local date and time in the user\'s time zone, as YYYY-MM-DDTHH:mm';
const string = (description: string) => ({ type: 'string', description });

export const actionTools: Record<ActionType, ToolSpec> = {
  create_task: {
    name: 'create_task',
    description: 'Propose adding a task to the user\'s task list. Call once per task.',
    schema: {
      properties: {
        title: string('Short title'), notes: string('Extra detail'), due: string(local),
        priority: { type: 'string', enum: [...PRIORITIES] },
      },
      required: ['title'],
    },
  },
  create_reminder: {
    name: 'create_reminder',
    description: 'Propose a reminder that notifies the user at a time. Ask for the time if it is missing.',
    schema: {
      properties: { title: string('What to remind about'), when: string(local), recurrence: { type: 'string', enum: [...RECURRENCES] } },
      required: ['title', 'when'],
    },
  },
  save_memory: {
    name: 'save_memory',
    description: 'Propose keeping one lasting fact or preference about the user for later chats. Use it when the user asks you to ' +
      'remember something, or states a clear long-term preference. Never for passwords, payment details, IDs, health, beliefs or other sensitive data.',
    schema: { properties: { content: string('One short sentence') }, required: ['content'] },
  },
  draft_message: {
    name: 'draft_message',
    description: 'Propose saving a finished message draft to the user\'s Studio. It is not sent to anyone. Use it when the user asks to save or prepare a message.',
    schema: {
      properties: { recipient: string('Who it is for'), subject: string('Subject line'), body: string('Full message text') },
      required: ['body'],
    },
  },
  github_comment: {
    name: 'github_comment',
    description: 'Propose a comment on a pull request, in the user\'s name. Use it only when the user asks to post one.',
    schema: { properties: { repo: string('owner/name'), number: { type: 'integer' }, body: string('The full comment, in Markdown') }, required: ['repo', 'number', 'body'] },
  },
};

export function localToIso(value: string, timezone: string): string {
  const date = DateTime.fromISO(value, { zone: timezone });
  if (!date.isValid) throw new AppError(400, 'validation', { fields: ['date'] });
  return date.toUTC().toISO();
}

const luhn = (digits: string) => [...digits].reverse().reduce((sum, d, i) => {
  const n = Number(d) * (i % 2 ? 2 : 1);
  return sum + (n > 9 ? n - 9 : n);
}, 0) % 10 === 0;

/** Blocks the obvious secrets, whatever the model decides to propose. */
export function looksSensitive(text: string): boolean {
  const numbers = text.match(/\d(?:[ -]?\d){12,18}/g) ?? [];
  return numbers.some((n) => luhn(n.replace(/\D/g, ''))) ||
    /\b(password|passcode|pin code|cvv|api key|secret key|mot de passe|code pin)\b|كلمة (ال)?(مرور|سر)|الرقم السري/i.test(text);
}

/** Turns model input into a validated payload. Throws on anything malformed. */
export function toPayload(type: ActionType, input: unknown, timezone: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null) throw new AppError(400, 'validation');
  const { due, when, ...rest } = input as Record<string, unknown>;
  const raw: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null));
  if (type === 'create_task') raw.due_at = due ? localToIso(String(due), timezone) : null;
  if (type === 'create_reminder') {
    raw.remind_at = localToIso(String(when), timezone);
    raw.timezone = timezone;
  }
  if (type === 'github_comment') return validatePayload(type, { recipient: `${String(raw.repo)}#${String(raw.number)}`, body: raw.body }, true);
  return validatePayload(type, raw, true);
}

export function validatePayload(type: ActionType, payload: unknown, fromModel = false): Record<string, unknown> {
  const parsed = actionPayloads[type].parse(payload) as Record<string, unknown>;
  if (type === 'create_reminder' && new Date(parsed.remind_at as string) <= new Date()) {
    throw new AppError(400, 'validation', { fields: ['remind_at'] });
  }
  if (type === 'save_memory' && fromModel && looksSensitive(String(parsed.content))) {
    throw new AppError(400, 'validation', { fields: ['content'] });
  }
  return parsed;
}

export const PROPOSAL_COLUMNS = 'id, type, payload, payload_hash, origin, status, message_id, expires_at, created_at';

export async function propose(admin: Db, values: {
  user_id: string; type: ActionType; payload: Record<string, unknown>; origin: 'chat' | 'file';
  conversation_id?: string | null; message_id?: string | null;
}): Promise<ActionProposal> {
  const proposal = ok(await admin.from('action_proposals').insert(values).select(PROPOSAL_COLUMNS).single()) as ActionProposal;
  ok(await admin.from('action_logs').insert({
    proposal_id: proposal.id, user_id: values.user_id, event: 'proposed', payload_hash: proposal.payload_hash, detail: proposal.payload,
  }).select('id'));
  return proposal;
}
