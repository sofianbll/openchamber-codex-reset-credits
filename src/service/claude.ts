import { execFile } from 'node:child_process';
import { open, readlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { Failure, isRecord, type Credit, type RedeemResult } from '../contracts.ts';
import type { Account } from './accounts.ts';

const exec = promisify(execFile);
const origin = 'https://api.anthropic.com';
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const grantID = /^[a-z0-9_-]{1,40}$/;
const maxBytes = 64 * 1024;
const localAccount = { id: 'claude:local', label: 'Claude Code', active: false, provider: 'claude' } as const;

async function readLogin(): Promise<unknown> {
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await exec('/usr/bin/security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'], {
        timeout: 5000, maxBuffer: maxBytes,
      });
      return JSON.parse(stdout);
    } catch (error) {
      // Only a missing Keychain entry may fall back to disk; never reuse stale credentials after a denial.
      if (!isRecord(error) || error.code !== 44) throw new Failure('CLAUDE_SIGN_IN_REQUIRED');
    }
  }
  const file = await open(join(homedir(), '.claude', '.credentials.json'), 'r');
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > maxBytes) throw new Failure('CLAUDE_SIGN_IN_REQUIRED');
    return JSON.parse(buffer.toString('utf8', 0, bytesRead));
  } finally { await file.close(); }
}

// Anthropic only exposes reset tickets to the Claude Code surface, identified by these headers
// and gated on the CLI version, so present the installed Claude Code version.
let cliVersion: Promise<string> | undefined;
function claudeVersion(): Promise<string> {
  return cliVersion ??= readlink(join(homedir(), '.local', 'bin', 'claude'))
    .then(target => basename(target).match(/^\d+\.\d+\.\d+$/)?.[0] ?? fallbackVersion, () => fallbackVersion);
}
const fallbackVersion = '2.1.330';

export async function claudeRequest(fetch: typeof globalThis.fetch, access: string, path: string, body?: object): Promise<unknown> {
  let response: Response;
  const version = await claudeVersion();
  try {
    response = await fetch(`${origin}${path}`, {
      // The keychain read, profile, preflight and POST must fit the host's 20 s proxy deadline.
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(body ? 7000 : 3000),
      headers: { Authorization: `Bearer ${access}`, 'anthropic-beta': 'oauth-2025-04-20',
        'x-app': 'cli', 'User-Agent': `claude-cli/${version} (external, cli)`,
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch { throw new Failure('CLAUDE_UNREACHABLE'); }
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 429) throw new ClaudeRateLimited(Number(response.headers.get('retry-after')));
    throw new Failure(response.status === 401 || response.status === 403 ? 'CLAUDE_SIGN_IN_REQUIRED' :
      response.status === 404 ? 'NOT_SUPPORTED' : 'CLAUDE_UNREACHABLE');
  }
  try { return await response.json(); } catch { throw new Failure('INVALID_RESPONSE'); }
}

export async function readClaudeAccount(fetch: typeof globalThis.fetch, login = readLogin): Promise<Account> {
  try {
    const raw = await login();
    const oauth = isRecord(raw) ? raw.claudeAiOauth : null;
    if (!isRecord(oauth) || typeof oauth.accessToken !== 'string' || !/^[!-~]{1,4096}$/.test(oauth.accessToken) ||
      typeof oauth.expiresAt !== 'number' || !Number.isFinite(oauth.expiresAt) || oauth.expiresAt <= Date.now() ||
      !Array.isArray(oauth.scopes) || !oauth.scopes.includes('user:profile')) throw new Failure('CLAUDE_SIGN_IN_REQUIRED');
    const access = oauth.accessToken;
    const profile = await claudeRequest(fetch, access, '/api/oauth/profile');
    const account = isRecord(profile) ? profile.account : null;
    const organization = isRecord(profile) ? profile.organization : null;
    if (!isRecord(account) || typeof account.uuid !== 'string' || !uuid.test(account.uuid) ||
      typeof account.email !== 'string' || !account.email || account.email.length > 320 ||
      !isRecord(organization) || typeof organization.uuid !== 'string' || !uuid.test(organization.uuid)) {
      throw new Failure('INVALID_RESPONSE');
    }
    return { ...localAccount, id: `claude:${account.uuid}:${organization.uuid}`.toLowerCase(),
      label: account.email, access, accountID: `${account.uuid}:${organization.uuid}`.toLowerCase(), organizationID: organization.uuid };
  } catch (error) {
    return { ...localAccount, access: '', accountID: null, error: error instanceof Failure ? error.code : 'CLAUDE_SIGN_IN_REQUIRED' };
  }
}

export function parseClaudeCredits(value: unknown, now: number): { credits: Credit[]; availableCount: number } {
  if (!isRecord(value)) throw new Failure('INVALID_RESPONSE');
  if (value.cedar_ember == null) throw new Failure('NOT_SUPPORTED');
  const status = value.cedar_ember;
  if (!isRecord(status) || typeof status.eligible !== 'boolean') throw new Failure('INVALID_RESPONSE');
  if (!status.eligible && status.ineligible_reason === 'surface') throw new Failure('CLAUDE_SURFACE_UNSUPPORTED');
  if (!status.eligible) return { credits: [], availableCount: 0 };
  if (!Array.isArray(status.grants) || status.grants.length > 200) throw new Failure('INVALID_RESPONSE');
  const credits: Credit[] = [];
  const seen = new Set<string>();
  const cooldown = status.cooldown_until == null ? 0 : typeof status.cooldown_until === 'string' ? Date.parse(status.cooldown_until) : NaN;
  let availableCount = 0;
  for (const grant of status.grants) {
    if (!isRecord(grant) || typeof grant.id !== 'string' || !grantID.test(grant.id) || seen.has(grant.id) ||
      typeof grant.resets_left !== 'number' || !Number.isSafeInteger(grant.resets_left) || grant.resets_left < 0 ||
      grant.resets_left > 50 || typeof grant.paused !== 'boolean' || typeof grant.ends_at !== 'string' ||
      !Number.isFinite(Date.parse(grant.ends_at)) || !Array.isArray(grant.clears)) throw new Failure('INVALID_RESPONSE');
    const starts = grant.starts_at == null ? null : grant.starts_at;
    if (starts !== null && (typeof starts !== 'string' || !Number.isFinite(Date.parse(starts)))) throw new Failure('INVALID_RESPONSE');
    seen.add(grant.id);
    const expired = Date.parse(grant.ends_at) <= now;
    const held = !expired && !grant.paused && (starts === null || Date.parse(starts) <= now);
    const clears = grant.clears;
    const matchesLimit = status.at_limit === true && Array.isArray(status.exhausted) &&
      status.exhausted.some(limit => clears.includes(limit) || (grant.gives_back_weekly === true && limit === 'seven_day'));
    const usable = held && cooldown <= now && grant.usable_now === true &&
      (grant.use_requires_limit === false || matchesLimit) &&
      Array.isArray(grant.blocking) && grant.blocking.every(limit => clears.includes(limit));
    const session = grant.clears.includes('five_hour');
    const weekly = grant.clears.some(limit => typeof limit === 'string' && limit.startsWith('seven_day'));
    const type = grant.gives_back_weekly === true ? 'fable' :
      grant.type === 'session' || grant.type === 'weekly' || grant.type === 'full' ? grant.type :
      session && weekly ? 'full' : session ? 'session' : weekly ? 'weekly' : '';
    if (held) availableCount += grant.resets_left;
    credits.push({ id: `${grant.id}:${grant.resets_left}`, reset_type: `claude_${type || 'reset'}`, title: null,
      description: null, granted_at: starts, expires_at: grant.ends_at, quantity: held ? grant.resets_left : 0,
      status: grant.resets_left === 0 ? 'used' : expired ? 'expired' : usable && type ? 'available' : 'unavailable' });
  }
  return { credits, availableCount };
}

export async function claudeCredits(fetch: typeof globalThis.fetch, account: Account, now: number) {
  return parseClaudeCredits(await claudeRequest(fetch, account.access, '/api/oauth/usage?cedar_ember=1&skip_spend=1'), now);
}

/** Anthropic rate-limits the usage route hard; `waitMs` honors Retry-After (1 min if absent, at most 15 min). */
export class ClaudeRateLimited extends Failure {
  readonly waitMs: number;
  constructor(seconds: number) {
    super('RATE_LIMITED');
    this.waitMs = Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds : 60, 900) * 1000;
  }
}

export class ClaudeRefused extends Failure {
  constructor() { super('CREDIT_UNAVAILABLE', 409); }
}

export async function redeemClaude(fetch: typeof globalThis.fetch, account: Account, credit: Credit, requestID: string): Promise<RedeemResult> {
  const id = credit.id.split(':')[0]!;
  if (!account.organizationID || !uuid.test(account.organizationID) || !grantID.test(id)) throw new Failure('INVALID_REQUEST', 400);
  const result = await claudeRequest(fetch, account.access, `/api/organizations/${account.organizationID}/reset_rate_limits`,
    { program: 'cedar_ember', grant_id: id, request_id: requestID });
  if (!isRecord(result)) throw new Failure('INVALID_RESPONSE');
  if (result.result === 'not_limited' || result.result === 'cooldown' || result.result === 'ineligible') {
    throw new ClaudeRefused();
  }
  if (result.result !== 'reset') throw new Failure('INVALID_RESPONSE');
  return { code: 'reset', windowsReset: null };
}
