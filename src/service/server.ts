import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Failure, parseRedeemInput } from '../contracts.ts';
import { createCreditsService } from './credits.ts';
import { readClaudeAccount } from './claude.ts';

function send(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(data));
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Failure('INVALID_REQUEST', 400);
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 4096) chunks.push(chunk);
  }
  if (size > 4096) throw new Failure('INVALID_REQUEST', 413);
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new Failure('INVALID_REQUEST', 400); }
}

export function createServiceServer(token: string, service = createCreditsService(),
  claude = createCreditsService({ accounts: async () => [await readClaudeAccount(fetch)], fetch, now: Date.now })) {
  if (!token) throw new Error('A service token is required');
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      send(response, 401, { error: 'UNAUTHORIZED' });
      return;
    }
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (request.method === 'GET' && url.pathname === '/health') send(response, 200, { ok: true });
      else if (request.method === 'GET' && url.pathname === '/accounts') {
        const force = url.searchParams.get('refresh') === '1';
        if (url.searchParams.get('claude') !== '1') send(response, 200, await service.list(force));
        else {
          const [codex, anthropic] = await Promise.allSettled([service.list(force), claude.list(force)]);
          if (anthropic.status === 'rejected') throw anthropic.reason;
          send(response, 200, { ...anthropic.value,
            accounts: [...(codex.status === 'fulfilled' ? codex.value.accounts : [{
              id: 'codex:unavailable', label: 'Codex', active: false, credits: null, availableCount: null,
              error: codex.reason instanceof Failure ? codex.reason.code : 'SERVICE_ERROR',
            }]), ...anthropic.value.accounts] });
        }
      } else if (request.method === 'POST' && url.pathname === '/redeem') {
        const input = parseRedeemInput(await readBody(request));
        const target = input.credentialID.startsWith('claude:') ? claude : service;
        send(response, 200, await target.redeem(input));
      }
      else send(response, 404, { error: 'NOT_FOUND' });
    } catch (error) {
      send(response, error instanceof Failure ? error.status : 500, { error: error instanceof Failure ? error.code : 'SERVICE_ERROR' });
    }
  });
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;
  return server;
}
