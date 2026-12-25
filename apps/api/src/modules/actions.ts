import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { decisionSchema, type ActionProposal } from '@whsto/core';
import { ok } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { page } from '../paging.ts';
import { PROPOSAL_COLUMNS, validatePayload } from './action-tools.ts';

const params = z.object({ id: z.uuid() });
const DECISION_STATUS: Record<string, number> = { not_found: 404, action_already_decided: 409, action_changed: 409, action_expired: 410 };

export async function actionRoutes(app: FastifyInstance) {
  const { admin, github } = app.services;

  app.get('/actions', async ({ user, query }) => {
    const { status, before } = z.object({ status: z.enum(['pending', 'decided']).default('pending'), before: z.iso.datetime({ offset: true }).optional() }).parse(query);
    const now = new Date().toISOString();
    let request = user.db.from('action_proposals').select(PROPOSAL_COLUMNS);
    request = status === 'pending'
      ? request.eq('status', 'pending').gt('expires_at', now)
      : request.or(`status.neq.pending,expires_at.lte.${now}`);
    return page<ActionProposal>(request, 'created_at', 30, before);
  });

  app.get('/actions/:id/logs', async (request) => {
    const { id } = params.parse(request.params);
    return ok(await request.user.db.from('action_logs').select('id, event, payload_hash, detail, created_at').eq('proposal_id', id).order('id'));
  });

  app.patch('/actions/:id', async (request) => {
    const { id } = params.parse(request.params);
    const { payload } = z.strictObject({ payload: z.unknown() }).parse(request.body);
    const current = ok(await request.user.db.from('action_proposals').select(PROPOSAL_COLUMNS).eq('id', id).single()) as ActionProposal;
    const valid = validatePayload(current.type, payload);
    // Matching on the old hash keeps two editors from overwriting each other.
    const rows = ok(await admin.from('action_proposals').update({ payload: valid })
      .eq('id', id).eq('user_id', request.user.id).eq('status', 'pending').eq('payload_hash', current.payload_hash)
      .gt('expires_at', new Date().toISOString()).select(PROPOSAL_COLUMNS)) as ActionProposal[];
    const updated = rows[0];
    if (!updated) throw new AppError(409, current.status === 'pending' ? 'action_expired' : 'action_already_decided');
    ok(await admin.from('action_logs').insert({
      proposal_id: id, user_id: request.user.id, event: 'edited', payload_hash: updated.payload_hash, detail: updated.payload,
    }).select('id'));
    return updated;
  });

  app.post('/actions/:id/decision', async (request) => {
    const { id } = params.parse(request.params);
    const body = decisionSchema.parse(request.body);
    const result = ok(await admin.rpc('decide_action', {
      p_user: request.user.id, p_proposal: id, p_hash: body.payload_hash, p_decision: body.decision,
    })) as { error?: string; type?: string; payload?: { recipient: string; body: string } };
    if (result.error === 'not_found') throw notFound();
    if (result.error) throw new AppError(DECISION_STATUS[result.error] ?? 409, result.error);
    if (result.type === 'github_comment') {
      let done: { url: string } | null = null;
      try {
        done = await github.comment(request.user.id, result.payload!.recipient, result.payload!.body);
        ok(await admin.from('action_proposals').update({ status: 'executed', result: done }).eq('id', id).select('id'));
      } catch (error) {
        request.log.warn({ err: error, action: id }, 'comment was not posted');
      }
      ok(await admin.from('action_logs').insert({ proposal_id: id, user_id: request.user.id, event: done ? 'executed' : 'failed', payload_hash: body.payload_hash, detail: done ?? {} }).select('id'));
    }
    request.log.info({ action: id, decision: body.decision, user: request.user.id }, 'action decided');
    return ok(await request.user.db.from('action_proposals').select(PROPOSAL_COLUMNS).eq('id', id).single());
  });
}
