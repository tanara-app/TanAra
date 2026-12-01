// The MCP address on Cloudflare (workers/mcp/index.js, MCP.md «Gemini»): its own sign-in metadata at the root of
// its domain, and everything else passed to the Supabase function untouched, with a fake upstream.
import { suite, test, eq, ok } from './harness.js';
import { handle, UPSTREAM, AUTH_SERVER } from '../workers/mcp/index.js';

const ORIGIN = 'https://tanara-mcp.example.workers.dev';

function upstream(reply) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, headers: Object.fromEntries(init.headers), body: init.body ? new TextDecoder().decode(init.body) : null });
    return reply(url, init);
  };
  return { calls, fetchImpl };
}
const none = () => { throw new Error('upstream should not be called'); };

suite('MCP proxy', () => {
  test('answers Gemini\'s first request (RFC 9728 at the domain root) itself, naming Supabase Auth', async () => {
    const res = await handle(new Request(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`), none);
    eq(res.status, 200);
    const body = await res.json();
    eq(body.resource, `${ORIGIN}/mcp`);
    eq(body.authorization_servers, [AUTH_SERVER]);
    eq(body.resource_name, 'TanAra', 'the name assistants show (the user\'s choice, 2026-12-01)');
    eq(res.headers.get('access-control-allow-origin'), '*');
  });

  test('the same metadata without the path, and under /mcp, for other clients', async () => {
    for (const p of ['/.well-known/oauth-protected-resource', '/mcp/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp/']) {
      const res = await handle(new Request(`${ORIGIN}${p}`), none);
      eq(res.status, 200, p);
      eq((await res.json()).resource, `${ORIGIN}/mcp`, p);
    }
  });

  test('a request without a token gets the function\'s 401, pointed at this address\'s metadata', async () => {
    const up = upstream(() => new Response('{"error":"unauthorized"}', {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'www-authenticate': `Bearer realm="tanara", resource_metadata="${UPSTREAM}/.well-known/oauth-protected-resource"`,
        'set-cookie': '__cf_bm=x',
      },
    }));
    const res = await handle(new Request(`${ORIGIN}/mcp`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }), up.fetchImpl);
    eq(res.status, 401);
    eq(res.headers.get('www-authenticate'), `Bearer realm="tanara", resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`);
    eq(res.headers.get('set-cookie'), null, 'Supabase\'s cookie stays behind');
    eq(res.headers.get('access-control-expose-headers'), 'WWW-Authenticate, Mcp-Session-Id');
    eq(up.calls[0].url, UPSTREAM);
  });

  test('a call passes the token, body and protocol version on, and the answer comes back as is', async () => {
    const answer = '{"jsonrpc":"2.0","id":1,"result":{"tools":[]}}';
    const up = upstream(() => new Response(answer, { status: 200, headers: { 'content-type': 'application/json' } }));
    const msg = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}';
    const res = await handle(new Request(`${ORIGIN}/mcp`, {
      method: 'POST', body: msg,
      headers: { authorization: 'Bearer tok', 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25', cookie: 'a=b', 'x-forwarded-for': '1.2.3.4' },
    }), up.fetchImpl);
    eq(res.status, 200);
    eq(await res.text(), answer);
    const c = up.calls[0];
    eq([c.method, c.body], ['POST', msg]);
    eq(c.headers.authorization, 'Bearer tok');
    eq(c.headers['mcp-protocol-version'], '2025-11-25');
    eq([c.headers.cookie, c.headers['x-forwarded-for']], [undefined, undefined], 'nothing but what the function reads');
  });

  test('a notification\'s 202 and the 405 of a GET come back unchanged', async () => {
    let up = upstream(() => new Response(null, { status: 202 }));
    eq((await handle(new Request(`${ORIGIN}/mcp`, { method: 'POST', body: '{}' }), up.fetchImpl)).status, 202);
    up = upstream(() => new Response('{"error":"method not allowed"}', { status: 405, headers: { allow: 'POST' } }));
    const res = await handle(new Request(`${ORIGIN}/mcp`), up.fetchImpl);
    eq([res.status, res.headers.get('allow'), up.calls[0].method], [405, 'POST', 'GET']);
  });

  test('a preflight is answered here', async () => {
    const res = await handle(new Request(`${ORIGIN}/mcp`, { method: 'OPTIONS' }), none);
    eq(res.status, 204);
    ok(res.headers.get('access-control-allow-headers').includes('mcp-protocol-version'));
  });

  test('a client looking for the authorization server at this root gets Supabase Auth\'s own metadata', async () => {
    const up = upstream(url => new Response(JSON.stringify({ issuer: AUTH_SERVER, from: url }), { headers: { 'content-type': 'application/json' } }));
    let res = await handle(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`), up.fetchImpl);
    eq((await res.json()).from, `${AUTH_SERVER}/.well-known/oauth-authorization-server`);
    res = await handle(new Request(`${ORIGIN}/.well-known/openid-configuration/mcp`), up.fetchImpl);
    eq((await res.json()).from, `${AUTH_SERVER}/.well-known/openid-configuration`);
  });

  test('any other path is a 404 that names the right address', async () => {
    const res = await handle(new Request(`${ORIGIN}/`), none);
    eq(res.status, 404);
    eq((await res.json()).mcp, `${ORIGIN}/mcp`);
  });
});
