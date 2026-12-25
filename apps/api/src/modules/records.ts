import type { FastifyInstance } from 'fastify';
import { z, type ZodType } from 'zod';
import {
  documentCreateSchema, documentUpdateSchema, memorySchema, pushTokenSchema,
  reminderCreateSchema, reminderUpdateSchema, taskCreateSchema, taskUpdateSchema,
} from '@whsto/core';
import { ok, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { nextOccurrence } from '../jobs/recurrence.ts';

const params = z.object({ id: z.uuid() });
type Row = Record<string, unknown>;

/** List, create, update and delete for a table whose RLS policy is "own rows only". */
function crud(app: FastifyInstance, table: string, options: {
  columns: string;
  order: [column: string, ascending: boolean];
  create: ZodType<Row>;
  update: ZodType<Row>;
  prepare?: (row: Row, id: string | null, context: { db: Db }) => Promise<Row> | Row;
}) {
  const prepare = options.prepare ?? ((row) => row);
  app.get(`/${table}`, async ({ user }) =>
    ok(await user.db.from(table).select(options.columns)
      .order(options.order[0], { ascending: options.order[1], nullsFirst: false }).limit(500)));
  app.post(`/${table}`, async ({ user, body }, reply) => {
    const row = await prepare(options.create.parse(body), null, { db: user.db });
    return reply.status(201).send(ok(await user.db.from(table).insert({ ...row, user_id: user.id }).select(options.columns).single()));
  });
  app.patch(`/${table}/:id`, async (request) => {
    const { id } = params.parse(request.params);
    const row = options.update.parse(request.body);
    if (!Object.keys(row).length) throw new AppError(400, 'validation');
    const { db } = request.user;
    return ok(await db.from(table).update(await prepare(row, id, { db })).eq('id', id).select(options.columns).single());
  });
  app.delete(`/${table}/:id`, async (request, reply) => {
    const { id } = params.parse(request.params);
    const rows = ok(await request.user.db.from(table).delete().eq('id', id).select('id'));
    if (!rows.length) throw notFound();
    return reply.status(204).send();
  });
}

const future = (iso: unknown) => {
  if (new Date(iso as string).getTime() <= Date.now()) throw new AppError(400, 'validation', { fields: ['remind_at'] });
};

export async function recordRoutes(app: FastifyInstance) {
  crud(app, 'tasks', {
    columns: 'id, title, notes, due_at, priority, status, source, completed_at, created_at',
    order: ['due_at', true], create: taskCreateSchema, update: taskUpdateSchema,
  });
  crud(app, 'documents', {
    columns: 'id, tool, title, content, source, updated_at',
    order: ['updated_at', false], create: documentCreateSchema, update: documentUpdateSchema,
  });
  crud(app, 'memories', {
    columns: 'id, content, source, created_at, updated_at',
    order: ['created_at', false], create: memorySchema, update: memorySchema,
  });
  app.delete('/memories', async ({ user }, reply) => {
    ok(await user.db.from('memories').delete().eq('user_id', user.id).select('id'));
    return reply.status(204).send();
  });

  crud(app, 'reminders', {
    columns: 'id, title, task_id, remind_at, timezone, recurrence, status, last_fired_at',
    order: ['remind_at', true], create: reminderCreateSchema, update: reminderUpdateSchema,
    async prepare(row, id, { db }) {
      if (row.remind_at) {
        future(row.remind_at);
        // A new time restarts the series and revives a completed reminder.
        return { ...row, anchor_at: row.remind_at, claimed_at: null, status: row.status ?? 'active' };
      }
      if (id && row.status === 'active') {
        const current = ok(await db.from('reminders').select('anchor_at, remind_at, timezone, recurrence').eq('id', id).single());
        if (new Date(current.remind_at) > new Date()) return row;
        // Resuming skips what was missed while paused.
        const next = nextOccurrence(new Date(current.anchor_at), (row.recurrence ?? current.recurrence) as never,
          (row.timezone ?? current.timezone) as string, new Date());
        if (!next) throw new AppError(400, 'validation', { fields: ['remind_at'] });
        return { ...row, remind_at: next.toISOString(), claimed_at: null };
      }
      return row;
    },
  });

  app.get('/notifications', async ({ user }) =>
    ok(await user.db.from('notifications').select('id, type, title, body, code, data, link, read_at, created_at')
      .order('created_at', { ascending: false }).limit(50)));
  app.post('/notifications/read', async ({ user }, reply) => {
    ok(await user.db.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null).select('id'));
    return reply.status(204).send();
  });

  // A device token moves to whoever signed in on that device last.
  app.post('/push-tokens', async ({ user, body }, reply) => {
    ok(await app.services.admin.from('push_tokens').upsert({ ...pushTokenSchema.parse(body), user_id: user.id }).select('token'));
    return reply.status(204).send();
  });
  app.delete('/push-tokens', async ({ user, body }, reply) => {
    const { token } = pushTokenSchema.pick({ token: true }).parse(body);
    ok(await app.services.admin.from('push_tokens').delete().eq('token', token).eq('user_id', user.id).select('token'));
    return reply.status(204).send();
  });
}
