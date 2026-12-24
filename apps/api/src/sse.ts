import type { FastifyReply } from 'fastify';
import type { StreamEvent } from '@whsto/core';

/** Takes over the response. Headers set earlier (CORS, security) are kept. */
export function openStream(reply: FastifyReply) {
  reply.hijack();
  const { raw } = reply;
  raw.writeHead(200, {
    ...(reply.getHeaders() as Record<string, string>),
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    'x-accel-buffering': 'no',
  });
  // Comments keep proxies from closing the connection while a model thinks.
  const ping = setInterval(() => raw.write(': ping\n\n'), 15_000);
  const open = () => !raw.destroyed && !raw.writableEnded;
  return {
    send(event: StreamEvent) {
      if (open()) raw.write(`data: ${JSON.stringify(event)}\n\n`);
    },
    close() {
      clearInterval(ping);
      if (open()) raw.end();
    },
  };
}
