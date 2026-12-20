import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/offlineAccess.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { evaluateOfflineToken } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const nowMs = Date.parse('2026-12-20T12:00:00Z');
const docId = 'document-1';
const accountEmail = 'recipient@example.com';

function token(claims = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ docId, email: accountEmail, exp: (nowMs + 3_600_000) / 1000, ...claims })).toString('base64url');
  return `${header}.${payload}.test-signature`;
}

function check(overrides = {}) {
  return evaluateOfflineToken({
    token: token(), windowEnd: new Date(nowMs + 3_600_000).toISOString(),
    accountEmail, docId, nowMs, lastServerTimeMs: nowMs,
    ...overrides,
  });
}

test('allows a matching token inside its offline window', () => {
  assert.deepEqual(check(), { ok: true, untilMs: nowMs + 3_600_000 });
});

test('refuses a token for another account or document', () => {
  assert.equal(check({ token: token({ email: 'other@example.com' }) }).kind, 'wrong_account');
  assert.equal(check({ token: token({ docId: 'another-document' }) }).ok, false);
});

test('refuses expired tokens and ended access', () => {
  assert.equal(check({ token: token({ exp: (nowMs - 1000) / 1000 }) }).ok, false);
  assert.equal(check({ accessExpiresAt: new Date(nowMs - 1000).toISOString() }).ok, false);
});

test('refuses a clock moved behind the last observed server time', () => {
  assert.equal(check({ lastServerTimeMs: nowMs + 6 * 60_000 }).ok, false);
});
