import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { GitHubStatus } from '@whsto/core';
import { strictRateLimit } from '../context.ts';

/** Connecting a person's own GitHub account. Reading happens in a chat; see chat-tools.ts. */
export async function githubRoutes(app: FastifyInstance) {
  const { github } = app.services;
  app.get('/github', async ({ user }): Promise<GitHubStatus> => ({ available: github.canConnect, login: await github.connection(user.id) }));
  app.post('/github/connect', strictRateLimit, async ({ user }) => github.start(user.id));
  app.post('/github/finish', async ({ user, body }) => github.finish(user.id, z.strictObject({ handle: z.string().max(1000) }).parse(body).handle));
  app.delete('/github', async ({ user }, reply) => {
    await github.disconnect(user.id);
    return reply.status(204).send();
  });
}
