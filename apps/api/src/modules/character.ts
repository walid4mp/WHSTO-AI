import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FAMILY_ACTS, FAMILY_IDS, familyOf, familyTalkSchema, RELATIVES, type FamilyId, type FamilyLine } from '@whsto/core';
import { aiRateLimit, callContext, consume, release } from '../context.ts';
import { AppError } from '../errors.ts';
import { familySchema, familySystem } from './prompts.ts';

const MAX_LINES = 8;
const about = (id: FamilyId) => (id === 'whsto' ? '- whsto: the father, WHSTO. Cheerful, kind and a little proud of his crown.' : `- ${id}: ${RELATIVES[id].name.en}, ${RELATIVES[id].role.en.toLowerCase()}. ${RELATIVES[id].about.en}`);
const line = z.object({ who: z.enum(FAMILY_IDS), text: z.string().trim().min(1).max(400), act: z.enum(FAMILY_ACTS).nullable().catch(null) });

export async function characterRoutes(app: FastifyInstance) {
  const { ai } = app.services;

  app.post('/character/family-talk', aiRateLimit, async (request, reply): Promise<{ lines: FamilyLine[] }> => {
    const { topic, children, locale } = familyTalkSchema.parse(request.body);
    if (!await ai.can('text')) throw new AppError(503, 'ai_unavailable');
    const members = familyOf(children);
    const charge = await consume(app, request.user.id, 'message');
    try {
      const text = await ai.text({
        system: familySystem(members.map(about), FAMILY_ACTS, locale),
        messages: [{ role: 'user', parts: [{ type: 'text', text: `Topic: ${topic}` }] }],
        maxTokens: 4000, effort: 'low', jsonSchema: familySchema(members, FAMILY_ACTS),
      }, callContext(request, reply, 'family'), { tier: 'fast' });
      // Whatever the model wrote, only people of this family and movements that exist get through.
      const { lines } = z.object({ lines: z.array(z.unknown()) }).parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
      const good = lines.flatMap((l) => line.safeParse(l).data ?? []).filter((l) => members.includes(l.who)).slice(0, MAX_LINES);
      if (!good.length) throw new AppError(502, 'ai_failed');
      return { lines: good };
    } catch (error) {
      await release(app, request.user.id, charge);
      if (error instanceof SyntaxError || error instanceof z.ZodError) throw new AppError(502, 'ai_failed');
      throw error;
    }
  });
}
