import { DateTime } from 'luxon';
import type { ActionProposal, Attachment, Creation, Message } from '@whsto/core';
import type { ChatMessage, Part } from '../ai/types.ts';
import type { CallContext } from '../ai/router.ts';
import type { Services } from '../context.ts';
import { ok, type Db } from '../db.ts';
import type { Storage } from '../storage.ts';
import { selectPassages } from '../files/passages.ts';
import { PROPOSAL_COLUMNS } from './action-tools.ts';

export const MESSAGE_COLUMNS = 'id, conversation_id, role, content, status, error_code, model, provider, sources, created_at';
export const FILE_COLUMNS = 'id, name, mime, size_bytes, kind, status, truncated, created_at';

const MAX_MESSAGES = 40;
const MAX_CHARS = 80_000;
const MAX_FILE_CHARS = 120_000;
const MAX_IMAGES = 8;
const MAX_PDF_BYTES = 10 * 1024 * 1024;
const STALE_MS = 10 * 60_000;

/** Adds files and proposals to message rows. `db` is the user's client, so RLS applies. */
export async function withRelations(db: Db, rows: Message[], storage?: Storage): Promise<Message[]> {
  const ids = rows.map((m) => m.id);
  if (!ids.length) return [];
  const [links, actions, media] = await Promise.all([
    db.from('message_attachments').select(`message_id, position, attachments!inner(${FILE_COLUMNS}, storage_path)`).in('message_id', ids).order('position'),
    db.from('action_proposals').select(PROPOSAL_COLUMNS).in('message_id', ids).order('created_at'),
    // Pictures made in a chat remember their answer. One that was deleted is simply gone.
    db.from('media').select('id, prompt, status, options').in('options->>message_id', ids).order('created_at'),
  ]);
  const linked = ok(links) as unknown as { message_id: string; attachments: Attachment & { storage_path: string } }[];
  const pictures = ok(media) as (Creation & { options: { message_id?: string } })[];
  const images = linked.filter((l) => l.attachments.kind === 'image').map((l) => l.attachments.storage_path);
  const urls = storage && images.length ? await storage.links('attachments', images, 3600) : new Map<string, string>();
  const now = Date.now();
  return rows.map((m) => ({
    ...m,
    // The process answering this message died before it could finish.
    ...(m.status === 'streaming' && now - Date.parse(m.created_at) > STALE_MS ? { status: 'error' as const, error_code: 'ai_failed' } : {}),
    attachments: linked.filter((l) => l.message_id === m.id).map(({ attachments: { storage_path, ...a } }) => ({ ...a, url: urls.get(storage_path) ?? null })),
    actions: (ok(actions) as ActionProposal[]).filter((a) => a.message_id === m.id),
    creations: pictures.filter((c) => c.options.message_id === m.id).map(({ id, prompt, status }) => ({ id, prompt, status })),
  }));
}

const escapeAttribute = (value: string) => value.replace(/["<>&]/g, ' ');

/** Rebuilds the conversation for the model, within size limits. */
export async function buildHistory(services: Services, db: Db, conversationId: string, timezone: string, ctx: CallContext): Promise<ChatMessage[]> {
  const { ai, storage } = services;
  const recent = ok(await db.from('messages').select(MESSAGE_COLUMNS).eq('conversation_id', conversationId)
    .neq('status', 'streaming').order('created_at', { ascending: false }).limit(MAX_MESSAGES)) as Message[];
  const kept: Message[] = [];
  let chars = 0;
  for (const m of recent) {
    if (kept.length && chars + m.content.length > MAX_CHARS) break;
    if (m.role === 'assistant' && !m.content) continue;
    chars += m.content.length;
    kept.unshift(m);
  }
  while (kept[0]?.role === 'assistant') kept.shift();
  const messages = await withRelations(db, kept);
  const question = messages.at(-1)?.content ?? '';

  // Newest files get the space first.
  const files = messages.flatMap((m) => m.attachments).reverse();
  const unique = [...new Map(files.map((f) => [f.id, f])).values()];
  const parts = new Map<string, Part>();
  const rows = unique.length
    ? ok(await db.from('attachments').select('id, storage_path, extracted_text').in('id', unique.map((f) => f.id)))
    : [];
  const canEmbed = await ai.can('embeddings');
  const canReadPdf = await ai.can('text', { pdf: true });
  const canSee = await ai.can('text', { vision: true });
  let textBudget = MAX_FILE_CHARS;
  // Files sent together share the space, the shortest first, so none of them is left out of a comparison.
  const together = new Map(messages.flatMap((m, i) => m.attachments.map((f) => [f.id, i] as const)));
  const length = (id: string) => (rows.find((r) => r.id === id)?.extracted_text as string | null)?.length ?? 0;
  unique.sort((a, b) => together.get(b.id)! - together.get(a.id)! || length(a.id) - length(b.id));
  let images = 0;
  for (const [i, file] of unique.entries()) {
    const row = rows.find((r) => r.id === file.id);
    if (!row) continue;
    const label = `<file name="${escapeAttribute(file.name)}">`;
    const download = () => storage.get('attachments', row.storage_path as string);
    if (file.kind === 'image') {
      if (!canSee || ++images > MAX_IMAGES) parts.set(file.id, { type: 'text', text: `${label}An image that is not shown to you.</file>` });
      else parts.set(file.id, { type: 'image', mime: file.mime, data: await download() });
    } else if (row.extracted_text) {
      const sharing = unique.slice(i).filter((f) => together.get(f.id) === together.get(file.id) && length(f.id)).length;
      const passage = await selectPassages({ id: file.id, text: row.extracted_text }, question, Math.max(2000, Math.floor(textBudget / sharing)),
        canEmbed ? (texts) => ai.embed(texts, { ...ctx, task: 'embed' }) : undefined);
      textBudget -= passage.text.length;
      const note = passage.partial ? '[Long file: only the passages closest to the question are included.]\n' : '';
      parts.set(file.id, { type: 'text', text: `${label}\n${note}${passage.text}\n</file>` });
    } else if (file.mime === 'application/pdf' && file.status === 'no_text' && canReadPdf && file.size_bytes <= MAX_PDF_BYTES) {
      parts.set(file.id, { type: 'pdf', name: file.name, data: await download() });
    } else {
      parts.set(file.id, { type: 'text', text: `${label}No readable text could be extracted from this file.</file>` });
    }
  }

  const sent = new Set<string>();
  return messages.map((m, i): ChatMessage => {
    if (m.role === 'assistant') return { role: 'assistant', parts: [{ type: 'text', text: m.content }] };
    const proposals = messages[i - 1]?.actions.map((a) => `${a.type} ${JSON.stringify(a.payload.title ?? a.payload.content ?? a.payload.subject ?? '')} is ${a.status}`) ?? [];
    const pictures = messages[i - 1]?.creations?.map((c) => `picture ${JSON.stringify(c.prompt.slice(0, 600))} ${c.status === 'ready' ? 'was shown' : c.status === 'failed' ? 'could not be made' : 'is still being made'}`) ?? [];
    const time = DateTime.fromISO(m.created_at).setZone(timezone).toFormat('cccc yyyy-MM-dd HH:mm');
    const attached = m.attachments.flatMap((f): Part[] => {
      if (sent.has(f.id)) return [];
      sent.add(f.id);
      const part = parts.get(f.id);
      return part ? [part] : [];
    });
    return {
      role: 'user',
      parts: [...attached, { type: 'text', text: `[${[time, ...proposals, ...pictures].join('; ')}]\n${m.content || 'See the attached files.'}` }],
    };
  });
}
