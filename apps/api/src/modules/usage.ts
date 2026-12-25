import type { FastifyInstance } from 'fastify';
import type { Usage, UsageKind } from '@whsto/core';
import { ok } from '../db.ts';

const ORDER: UsageKind[] = ['message', 'image', 'file', 'voice', 'search', 'create'];

export async function usageRoutes(app: FastifyInstance) {
  app.get('/usage', async ({ user }): Promise<Usage> => {
    const now = new Date();
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const day = now.toISOString().slice(0, 10);
    const [limits, overrides, counters] = await Promise.all([
      user.db.from('usage_limits').select('kind, daily, monthly'),
      user.db.from('user_usage_limits').select('kind, daily, monthly'),
      user.db.from('usage_counters').select('kind, period, period_start, used').gte('period_start', month.toISOString().slice(0, 10)),
    ]);
    const used = (kind: string, period: string) =>
      ok(counters).find((c) => c.kind === kind && c.period === period && (period === 'month' || c.period_start === day))?.used ?? 0;
    return {
      rows: ORDER.flatMap((kind) => {
        const base = ok(limits).find((l) => l.kind === kind);
        if (!base) return [];
        const own = ok(overrides).find((l) => l.kind === kind);
        return [{
          kind,
          day: { used: used(kind, 'day'), limit: own?.daily ?? base.daily },
          month: { used: used(kind, 'month'), limit: own?.monthly ?? base.monthly },
        }];
      }),
      day_resets_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString(),
      month_resets_at: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
    };
  });
}
