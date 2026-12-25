import type { FastifyInstance } from 'fastify';
import { USAGE_KINDS, type PlanLimit, type Usage } from '@whsto/core';
import { ok } from '../db.ts';

export async function usageRoutes(app: FastifyInstance) {
  app.get('/usage', async ({ user }): Promise<Usage> => {
    const now = new Date();
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const day = now.toISOString().slice(0, 10);
    const { admin } = app.services;
    const [limits, totals, counters] = await Promise.all([
      admin.rpc('user_limits', { p_user: user.id }),
      admin.rpc('usage_totals', { p_user: user.id, p_since: month.toISOString() }),
      user.db.from('usage_counters').select('kind, period, period_start, used').gte('period_start', month.toISOString().slice(0, 10)),
    ]);
    const used = (kind: string, period: string) =>
      ok(counters).find((c) => c.kind === kind && c.period === period && (period === 'month' || c.period_start === day))?.used ?? 0;
    return {
      rows: USAGE_KINDS.flatMap((kind) => {
        const limit = (ok(limits) as PlanLimit[]).find((l) => l.kind === kind);
        return limit ? [{ kind, day: { used: used(kind, 'day'), limit: limit.daily }, month: { used: used(kind, 'month'), limit: limit.monthly } }] : [];
      }),
      totals: ok(totals) as Usage['totals'],
      day_resets_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString(),
      month_resets_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
    };
  });
}
