// src/service/server.ts
import { createServer } from "node:http";

// src/contracts.ts
class Failure extends Error {
  code;
  status;
  constructor(code, status = 502) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var nullableText = (value) => {
  if (value === undefined || value === null)
    return null;
  if (typeof value !== "string" || value.length > 1e4)
    throw new Failure("INVALID_RESPONSE");
  return value;
};
var date = (value) => {
  const text = nullableText(value);
  if (text !== null && !Number.isFinite(Date.parse(text)))
    throw new Failure("INVALID_RESPONSE");
  return text;
};
function parseCredits(payload) {
  if (!isRecord(payload) || !Array.isArray(payload.credits) || payload.credits.length > 1000 || !Number.isSafeInteger(payload.available_count) || Number(payload.available_count) < 0) {
    throw new Failure("INVALID_RESPONSE");
  }
  const seen = new Set;
  const credits = payload.credits.map((credit) => {
    if (!isRecord(credit) || typeof credit.id !== "string" || !credit.id || credit.id.length > 500 || typeof credit.status !== "string" || !credit.status || typeof credit.reset_type !== "string" || !credit.reset_type || seen.has(credit.id))
      throw new Failure("INVALID_RESPONSE");
    if (credit.quantity !== undefined && (!Number.isSafeInteger(credit.quantity) || Number(credit.quantity) < 0))
      throw new Failure("INVALID_RESPONSE");
    seen.add(credit.id);
    return {
      id: credit.id,
      status: credit.status,
      reset_type: credit.reset_type,
      title: nullableText(credit.title),
      description: nullableText(credit.description),
      granted_at: date(credit.granted_at),
      expires_at: date(credit.expires_at),
      ...typeof credit.quantity === "number" ? { quantity: credit.quantity } : {}
    };
  });
  return { credits, availableCount: Number(payload.available_count) };
}
function canRedeem(credit, now = Date.now()) {
  return credit.status === "available" && !credit.redemption && (credit.expires_at === null || Date.parse(credit.expires_at) > now);
}
function parseRedeemInput(input) {
  if (!isRecord(input) || input.confirmed !== true || typeof input.credentialID !== "string" || !input.credentialID || input.credentialID.length > 500 || typeof input.creditID !== "string" || !input.creditID || input.creditID.length > 500) {
    throw new Failure("INVALID_REQUEST", 400);
  }
  return { credentialID: input.credentialID, creditID: input.creditID, confirmed: true };
}
function parseRedeemResult(input) {
  if (!isRecord(input) || typeof input.code !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.code) || input.windows_reset !== undefined && (!Number.isSafeInteger(input.windows_reset) || Number(input.windows_reset) < 0)) {
    throw new Failure("INVALID_RESPONSE");
  }
  return { code: input.code, windowsReset: input.windows_reset === undefined ? null : Number(input.windows_reset) };
}

// src/service/credits.ts
import { randomUUID } from "node:crypto";

// src/service/accounts.ts
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
var exec = promisify(execFile);
var defaultDatabase = join(homedir(), ".local", "share", "opencode", "opencode.db");
var query = `SELECT id, label, active,
  json_extract(value, '$.access') AS access,
  json_extract(value, '$.metadata.accountID') AS accountID
  FROM credential
  WHERE integration_id = 'openai' AND json_extract(value, '$.type') = 'oauth'
  ORDER BY time_created, id;`;
var sqliteReader = `
(async () => {
  let code = 'DATABASE_UNAVAILABLE';
  try {
    let sqlite, bun = false;
    const missing = (error) => ['ERR_UNKNOWN_BUILTIN_MODULE', 'ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'].includes(error?.code);
    try {
      sqlite = await import('node:sqlite');
    } catch (error) {
      if (!missing(error)) throw error;
      code = 'SQLITE_UNAVAILABLE';
      if (!process.versions.bun) throw error;
      try {
        sqlite = await import('bun:sqlite');
        bun = true;
      } catch (error) {
        if (!missing(error)) code = 'DATABASE_UNAVAILABLE';
        throw error;
      }
    }
    code = 'SQLITE_UNAVAILABLE';
    if (typeof (bun ? sqlite.Database : sqlite.DatabaseSync) !== 'function' ||
        (!bun && typeof sqlite.StatementSync?.prototype?.iterate !== 'function')) throw new Error();
    code = 'DATABASE_UNAVAILABLE';
    const db = bun
      ? new sqlite.Database(process.argv[1], { readonly: true, create: false })
      : new sqlite.DatabaseSync(process.argv[1], { readOnly: true });
    let rows;
    try {
      const result = [];
      let size = 2;
      for (const row of db.prepare(${JSON.stringify(query)}).iterate()) {
        const json = JSON.stringify(row);
        size += Buffer.byteLength(json) + (result.length ? 1 : 0);
        if (size > 2 * 1024 * 1024) throw new Error();
        result.push(json);
      }
      rows = '[' + result.join(',') + ']';
    } finally {
      db.close();
    }
    process.stdout.write(rows);
  } catch {
    process.stdout.write(code);
  }
})();
`;
async function readAccounts(database = defaultDatabase, execute = exec) {
  let rows;
  try {
    const { stdout } = await execute(process.execPath, ["--input-type=commonjs", "-e", sqliteReader, "--", database], {
      encoding: "utf8",
      timeout: 5000,
      maxBuffer: 2 * 1024 * 1024,
      killSignal: "SIGKILL",
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }
    });
    if (stdout === "SQLITE_UNAVAILABLE")
      throw new Failure("SQLITE_UNAVAILABLE", 503);
    if (Buffer.byteLength(stdout) > 2 * 1024 * 1024)
      throw new Error;
    rows = JSON.parse(stdout);
  } catch (error) {
    throw new Failure(error instanceof Failure && error.code === "SQLITE_UNAVAILABLE" ? "SQLITE_UNAVAILABLE" : "DATABASE_UNAVAILABLE", 503);
  }
  if (!Array.isArray(rows))
    throw new Failure("DATABASE_SCHEMA", 503);
  return rows.map((row) => {
    if (!isRecord(row) || typeof row.id !== "string" || typeof row.label !== "string" || typeof row.access !== "string" || !row.access || row.active !== 0 && row.active !== 1 || row.accountID !== null && typeof row.accountID !== "string")
      throw new Failure("DATABASE_SCHEMA", 503);
    return { id: row.id, label: row.label, active: row.active === 1, access: row.access, accountID: row.accountID };
  });
}

// src/service/claude.ts
import { execFile as execFile2 } from "node:child_process";
import { open, readlink } from "node:fs/promises";
import { homedir as homedir2 } from "node:os";
import { basename, join as join2 } from "node:path";
import { promisify as promisify2 } from "node:util";
var exec2 = promisify2(execFile2);
var origin = "https://api.anthropic.com";
var uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
var grantID = /^[a-z0-9_-]{1,40}$/;
var maxBytes = 64 * 1024;
var localAccount = { id: "claude:local", label: "Claude Code", active: false, provider: "claude" };
async function readLogin() {
  if (process.platform === "darwin") {
    try {
      const { stdout } = await exec2("/usr/bin/security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], {
        timeout: 5000,
        maxBuffer: maxBytes
      });
      return JSON.parse(stdout);
    } catch (error) {
      if (!isRecord(error) || error.code !== 44)
        throw new Failure("CLAUDE_SIGN_IN_REQUIRED");
    }
  }
  const file = await open(join2(homedir2(), ".claude", ".credentials.json"), "r");
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead > maxBytes)
      throw new Failure("CLAUDE_SIGN_IN_REQUIRED");
    return JSON.parse(buffer.toString("utf8", 0, bytesRead));
  } finally {
    await file.close();
  }
}
var cliVersion;
function claudeVersion() {
  return cliVersion ??= readlink(join2(homedir2(), ".local", "bin", "claude")).then((target) => basename(target).match(/^\d+\.\d+\.\d+$/)?.[0] ?? fallbackVersion, () => fallbackVersion);
}
var fallbackVersion = "2.1.330";
async function claudeRequest(fetch2, access, path, body) {
  let response;
  const version = await claudeVersion();
  try {
    response = await fetch2(`${origin}${path}`, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(body ? 7000 : 3000),
      headers: {
        Authorization: `Bearer ${access}`,
        "anthropic-beta": "oauth-2025-04-20",
        "x-app": "cli",
        "User-Agent": `claude-cli/${version} (external, cli)`,
        ...body ? { "Content-Type": "application/json" } : {}
      },
      ...body ? { body: JSON.stringify(body) } : {}
    });
  } catch {
    throw new Failure("CLAUDE_UNREACHABLE");
  }
  if (!response.ok) {
    response.body?.cancel().catch(() => {
      return;
    });
    if (response.status === 429)
      throw new ClaudeRateLimited(Number(response.headers.get("retry-after")));
    throw new Failure(response.status === 401 || response.status === 403 ? "CLAUDE_SIGN_IN_REQUIRED" : response.status === 404 ? "NOT_SUPPORTED" : "CLAUDE_UNREACHABLE");
  }
  try {
    return await response.json();
  } catch {
    throw new Failure("INVALID_RESPONSE");
  }
}
async function readClaudeAccount(fetch2, login = readLogin) {
  try {
    const raw = await login();
    const oauth = isRecord(raw) ? raw.claudeAiOauth : null;
    if (!isRecord(oauth) || typeof oauth.accessToken !== "string" || !/^[!-~]{1,4096}$/.test(oauth.accessToken) || typeof oauth.expiresAt !== "number" || !Number.isFinite(oauth.expiresAt) || oauth.expiresAt <= Date.now() || !Array.isArray(oauth.scopes) || !oauth.scopes.includes("user:profile"))
      throw new Failure("CLAUDE_SIGN_IN_REQUIRED");
    const access = oauth.accessToken;
    const profile = await claudeRequest(fetch2, access, "/api/oauth/profile");
    const account = isRecord(profile) ? profile.account : null;
    const organization = isRecord(profile) ? profile.organization : null;
    if (!isRecord(account) || typeof account.uuid !== "string" || !uuid.test(account.uuid) || typeof account.email !== "string" || !account.email || account.email.length > 320 || !isRecord(organization) || typeof organization.uuid !== "string" || !uuid.test(organization.uuid)) {
      throw new Failure("INVALID_RESPONSE");
    }
    return {
      ...localAccount,
      id: `claude:${account.uuid}:${organization.uuid}`.toLowerCase(),
      label: account.email,
      access,
      accountID: `${account.uuid}:${organization.uuid}`.toLowerCase(),
      organizationID: organization.uuid
    };
  } catch (error) {
    return { ...localAccount, access: "", accountID: null, error: error instanceof Failure ? error.code : "CLAUDE_SIGN_IN_REQUIRED" };
  }
}
function parseClaudeCredits(value, now) {
  if (!isRecord(value))
    throw new Failure("INVALID_RESPONSE");
  if (value.cedar_ember == null)
    throw new Failure("NOT_SUPPORTED");
  const status = value.cedar_ember;
  if (!isRecord(status) || typeof status.eligible !== "boolean")
    throw new Failure("INVALID_RESPONSE");
  if (!status.eligible && status.ineligible_reason === "surface")
    throw new Failure("CLAUDE_SURFACE_UNSUPPORTED");
  if (!status.eligible)
    return { credits: [], availableCount: 0 };
  if (!Array.isArray(status.grants) || status.grants.length > 200)
    throw new Failure("INVALID_RESPONSE");
  const credits = [];
  const seen = new Set;
  const cooldown = status.cooldown_until == null ? 0 : typeof status.cooldown_until === "string" ? Date.parse(status.cooldown_until) : NaN;
  let availableCount = 0;
  for (const grant of status.grants) {
    if (!isRecord(grant) || typeof grant.id !== "string" || !grantID.test(grant.id) || seen.has(grant.id) || typeof grant.resets_left !== "number" || !Number.isSafeInteger(grant.resets_left) || grant.resets_left < 0 || grant.resets_left > 50 || typeof grant.paused !== "boolean" || typeof grant.ends_at !== "string" || !Number.isFinite(Date.parse(grant.ends_at)) || !Array.isArray(grant.clears))
      throw new Failure("INVALID_RESPONSE");
    const starts = grant.starts_at == null ? null : grant.starts_at;
    if (starts !== null && (typeof starts !== "string" || !Number.isFinite(Date.parse(starts))))
      throw new Failure("INVALID_RESPONSE");
    seen.add(grant.id);
    const expired = Date.parse(grant.ends_at) <= now;
    const held = !expired && !grant.paused && (starts === null || Date.parse(starts) <= now);
    const clears = grant.clears;
    const matchesLimit = status.at_limit === true && Array.isArray(status.exhausted) && status.exhausted.some((limit) => clears.includes(limit) || grant.gives_back_weekly === true && limit === "seven_day");
    const usable = held && cooldown <= now && grant.usable_now === true && (grant.use_requires_limit === false || matchesLimit) && Array.isArray(grant.blocking) && grant.blocking.every((limit) => clears.includes(limit));
    const session = grant.clears.includes("five_hour");
    const weekly = grant.clears.some((limit) => typeof limit === "string" && limit.startsWith("seven_day"));
    const type = grant.gives_back_weekly === true ? "fable" : grant.type === "session" || grant.type === "weekly" || grant.type === "full" ? grant.type : session && weekly ? "full" : session ? "session" : weekly ? "weekly" : "";
    if (held)
      availableCount += grant.resets_left;
    credits.push({
      id: `${grant.id}:${grant.resets_left}`,
      reset_type: `claude_${type || "reset"}`,
      title: null,
      description: null,
      granted_at: starts,
      expires_at: grant.ends_at,
      quantity: held ? grant.resets_left : 0,
      status: grant.resets_left === 0 ? "used" : expired ? "expired" : usable && type ? "available" : "unavailable"
    });
  }
  return { credits, availableCount };
}
async function claudeCredits(fetch2, account, now) {
  return parseClaudeCredits(await claudeRequest(fetch2, account.access, "/api/oauth/usage?cedar_ember=1&skip_spend=1"), now);
}

class ClaudeRateLimited extends Failure {
  waitMs;
  constructor(seconds) {
    super("RATE_LIMITED");
    this.waitMs = Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds : 60, 900) * 1000;
  }
}

class ClaudeRefused extends Failure {
  constructor() {
    super("CREDIT_UNAVAILABLE", 409);
  }
}
async function redeemClaude(fetch2, account, credit, requestID) {
  const id = credit.id.split(":")[0];
  if (!account.organizationID || !uuid.test(account.organizationID) || !grantID.test(id))
    throw new Failure("INVALID_REQUEST", 400);
  const result = await claudeRequest(fetch2, account.access, `/api/organizations/${account.organizationID}/reset_rate_limits`, { program: "cedar_ember", grant_id: id, request_id: requestID });
  if (!isRecord(result))
    throw new Failure("INVALID_RESPONSE");
  if (result.result === "not_limited" || result.result === "cooldown" || result.result === "ineligible") {
    throw new ClaudeRefused;
  }
  if (result.result !== "reset")
    throw new Failure("INVALID_RESPONSE");
  return { code: "reset", windowsReset: null };
}

// src/service/credits.ts
var backend = "https://chatgpt.com/backend-api/wham/rate-limit-reset-credits";
function createCreditsService(deps = { accounts: readAccounts, fetch: globalThis.fetch, now: Date.now }) {
  let cached = null;
  let loading = null;
  let revision = 0;
  const attempts = new Map;
  const key = (account, creditID) => JSON.stringify([account.accountID, creditID]);
  const grantKey = (account, creditID) => key(account, account.provider === "claude" ? creditID.split(":")[0] : creditID);
  async function request(account, body) {
    if (!account.accountID)
      throw new Failure("ACCOUNT_ID_MISSING", 409);
    let response;
    try {
      response = await deps.fetch(body ? `${backend}/consume` : backend, {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${account.access}`,
          "ChatGPT-Account-Id": account.accountID,
          "User-Agent": "openchamber-dex-reset",
          ...body ? { "Content-Type": "application/json" } : {}
        },
        ...body ? { body: JSON.stringify(body) } : {}
      });
    } catch {
      throw new Failure("CODEX_UNREACHABLE");
    }
    if (!response.ok) {
      const code = response.status === 401 ? "SIGN_IN_REQUIRED" : response.status === 403 ? "ACCESS_DENIED" : response.status === 429 ? "RATE_LIMITED" : response.status === 404 ? "NOT_SUPPORTED" : "CODEX_ERROR";
      throw new Failure(code);
    }
    try {
      return await response.json();
    } catch {
      throw new Failure("INVALID_RESPONSE");
    }
  }
  const claudeLast = new Map;
  let claudeBlockedUntil = 0;
  async function claudeFor(account, fresh) {
    const now = deps.now(), last = claudeLast.get(account.id);
    if (!fresh && last && now - last.at < 60000)
      return last.result;
    try {
      if (now < claudeBlockedUntil)
        throw new Failure("RATE_LIMITED");
      const result = await claudeCredits(deps.fetch, account, now);
      claudeLast.set(account.id, { at: now, result });
      return result;
    } catch (error) {
      if (error instanceof ClaudeRateLimited)
        claudeBlockedUntil = now + error.waitMs;
      if (!fresh && last && error instanceof Failure && error.code === "RATE_LIMITED")
        return last.result;
      throw error;
    }
  }
  const creditsFor = async (account, fresh = false) => account.provider === "claude" ? claudeFor(account, fresh) : parseCredits(await request(account));
  function annotate(account, credits) {
    return credits.map((credit) => {
      const redemption = attempts.get(grantKey(account, credit.id)) ?? attempts.get(key(account, credit.id));
      return redemption ? { ...credit, redemption } : credit;
    });
  }
  async function list(force = false) {
    if (loading)
      return loading;
    if (!force && cached && deps.now() - Date.parse(cached.fetchedAt) < 30000)
      return cached;
    const started = revision;
    const operation = (async () => {
      const accounts = await deps.accounts();
      const results = await Promise.all(accounts.map(async (account) => {
        const visible = {
          id: account.id,
          label: account.label,
          active: account.active,
          ...account.provider ? { provider: account.provider } : {}
        };
        try {
          if (account.error)
            throw new Failure(account.error);
          const result = await creditsFor(account);
          return { ...visible, credits: annotate(account, result.credits), availableCount: result.availableCount, error: null };
        } catch (error) {
          return {
            ...visible,
            credits: null,
            availableCount: null,
            error: error instanceof Failure ? error.code : account.provider === "claude" ? "CLAUDE_UNREACHABLE" : "CODEX_ERROR"
          };
        }
      }));
      const snapshot = { fetchedAt: new Date(deps.now()).toISOString(), accounts: results };
      if (started !== revision) {
        loading = null;
        return list(true);
      }
      cached = snapshot;
      return snapshot;
    })().finally(() => {
      if (loading === operation)
        loading = null;
    });
    loading = operation;
    return operation;
  }
  async function redeem(body) {
    const input = parseRedeemInput(body);
    const account = (await deps.accounts()).find((candidate) => candidate.id === input.credentialID);
    if (!account)
      throw new Failure("ACCOUNT_NOT_FOUND", 404);
    if (!account.accountID)
      throw new Failure("ACCOUNT_ID_MISSING", 409);
    const exact = key(account, input.creditID);
    const target = grantKey(account, input.creditID);
    if (attempts.has(target) || attempts.has(exact))
      throw new Failure("ALREADY_REQUESTED", 409);
    attempts.set(target, "pending");
    cached = null;
    revision++;
    let sent = false;
    try {
      const { credits } = await creditsFor(account, true);
      const credit = credits.find((item) => item.id === input.creditID);
      if (!credit || !canRedeem(credit, deps.now()))
        throw new Failure("CREDIT_UNAVAILABLE", 409);
      sent = true;
      const requestID = randomUUID();
      const result = account.provider === "claude" ? await redeemClaude(deps.fetch, account, credit, requestID) : parseRedeemResult(await request(account, { credit_id: input.creditID, redeem_request_id: requestID }));
      attempts.delete(target);
      attempts.set(exact, "requested");
      return result;
    } catch (error) {
      if (sent && !(error instanceof ClaudeRefused)) {
        attempts.set(target, "unknown");
        throw new Failure("REDEMPTION_UNKNOWN", 409);
      }
      attempts.delete(target);
      throw error;
    } finally {
      cached = null;
      claudeLast.delete(account.id);
      revision++;
    }
  }
  return { list, redeem };
}

// src/service/server.ts
function send(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(data));
}
async function readBody(request) {
  if (!request.headers["content-type"]?.startsWith("application/json"))
    throw new Failure("INVALID_REQUEST", 400);
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 4096)
      chunks.push(chunk);
  }
  if (size > 4096)
    throw new Failure("INVALID_REQUEST", 413);
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Failure("INVALID_REQUEST", 400);
  }
}
function createServiceServer(token, service = createCreditsService(), claude = createCreditsService({ accounts: async () => [await readClaudeAccount(fetch)], fetch, now: Date.now })) {
  if (!token)
    throw new Error("A service token is required");
  const server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      send(response, 401, { error: "UNAUTHORIZED" });
      return;
    }
    try {
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/health")
        send(response, 200, { ok: true });
      else if (request.method === "GET" && url.pathname === "/accounts") {
        const force = url.searchParams.get("refresh") === "1";
        if (url.searchParams.get("claude") !== "1")
          send(response, 200, await service.list(force));
        else {
          const [codex, anthropic] = await Promise.allSettled([service.list(force), claude.list(force)]);
          if (anthropic.status === "rejected")
            throw anthropic.reason;
          send(response, 200, {
            ...anthropic.value,
            accounts: [...codex.status === "fulfilled" ? codex.value.accounts : [{
              id: "codex:unavailable",
              label: "Codex",
              active: false,
              credits: null,
              availableCount: null,
              error: codex.reason instanceof Failure ? codex.reason.code : "SERVICE_ERROR"
            }], ...anthropic.value.accounts]
          });
        }
      } else if (request.method === "POST" && url.pathname === "/redeem") {
        const input = parseRedeemInput(await readBody(request));
        const target = input.credentialID.startsWith("claude:") ? claude : service;
        send(response, 200, await target.redeem(input));
      } else
        send(response, 404, { error: "NOT_FOUND" });
    } catch (error) {
      send(response, error instanceof Failure ? error.status : 500, { error: error instanceof Failure ? error.code : "SERVICE_ERROR" });
    }
  });
  server.requestTimeout = 20000;
  server.headersTimeout = 1e4;
  return server;
}

// src/service/main.ts
var port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
var token = process.env.OPENCHAMBER_SERVICE_TOKEN;
if (!Number.isInteger(port) || port < 1 || port > 65535 || !token) {
  throw new Error("OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required");
}
createServiceServer(token).listen(port, "127.0.0.1");
