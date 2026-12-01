/*
  TanAra's MCP address on a domain whose root is ours (MCP.md, «Gemini»): a Cloudflare Worker in front of the
  Supabase Edge Function `mcp`.

    https://tanara-mcp.<account>.workers.dev/mcp

  Why it exists: some clients (Gemini, 2026-12-01) look for the sign-in details only where RFC 9728 puts them by
  default, at the root of the server's domain (/.well-known/oauth-protected-resource/<path>), and stop at the first
  answer even if it is an error. On whmzjvmeyxdoqjtkukix.supabase.co that root belongs to Supabase's gateway, which
  answers 401, so those clients can't connect to the function directly. Here the root is ours:

  - /.well-known/oauth-protected-resource[/mcp]: this address's own protected-resource metadata, naming Supabase Auth
    as the authorization server (the same one the function names, so sign-in, consent page and tokens are unchanged).
  - /.well-known/oauth-authorization-server and /openid-configuration (with or without /mcp): Supabase Auth's own
    metadata, for a client that wrongly looks for it at the MCP server's root (better than a 404).
  - /mcp: everything else is passed to the function as is; the 401's WWW-Authenticate is pointed at this address's
    metadata instead of the function's.

  No secrets, no state, no logs of its own: the member's token passes through untouched and the function checks it.
  Tested in tests/mcpProxy.test.js; deployed with `npx wrangler deploy` from this folder (MCP.md «استقرار»).
*/
export const SUPABASE = 'https://whmzjvmeyxdoqjtkukix.supabase.co';
export const UPSTREAM = `${SUPABASE}/functions/v1/mcp`;
export const AUTH_SERVER = `${SUPABASE}/auth/v1`;
const UPSTREAM_METADATA = `${UPSTREAM}/.well-known/oauth-protected-resource`;
const MCP_PATH = '/mcp';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Request headers the function reads; nothing else (cookies, the client's IP) goes on.
const FORWARD = ['authorization', 'content-type', 'accept', 'mcp-protocol-version', 'mcp-session-id', 'last-event-id', 'user-agent'];
// Response headers a client needs back; Supabase's own (cookies, gateway ids) stay behind.
const RETURN = ['content-type', 'www-authenticate', 'allow', 'mcp-session-id'];

const PRM_PATHS = new Set([
  '/.well-known/oauth-protected-resource',
  `/.well-known/oauth-protected-resource${MCP_PATH}`,
  `${MCP_PATH}/.well-known/oauth-protected-resource`,
]);
const AS_PATHS = {
  oauth: ['/.well-known/oauth-authorization-server', `/.well-known/oauth-authorization-server${MCP_PATH}`, `${MCP_PATH}/.well-known/oauth-authorization-server`],
  openid: ['/.well-known/openid-configuration', `/.well-known/openid-configuration${MCP_PATH}`, `${MCP_PATH}/.well-known/openid-configuration`],
};

export const protectedResource = origin => ({
  resource: `${origin}${MCP_PATH}`,
  authorization_servers: [AUTH_SERVER],
  bearer_methods_supported: ['header'],
  scopes_supported: ['openid', 'email', 'profile'],
  resource_name: 'تن‌آرا (TanAra)',
  resource_documentation: 'https://github.com/tanara-app/TanAra/blob/main/MCP.md',
});

async function pass(upstreamUrl, req, fetchImpl, rewrite = v => v) {
  const headers = new Headers();
  for (const h of FORWARD) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const res = await fetchImpl(upstreamUrl, { method: req.method, headers, body: hasBody ? await req.arrayBuffer() : undefined });
  const out = new Headers(CORS);
  for (const h of RETURN) { const v = res.headers.get(h); if (v) out.set(h, rewrite(v, h)); }
  const empty = res.status === 204 || res.status === 304 || req.method === 'HEAD';
  return new Response(empty ? null : await res.arrayBuffer(), { status: res.status, headers: out });
}

export async function handle(req, fetchImpl = fetch) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  if (PRM_PATHS.has(path)) return json(protectedResource(url.origin));
  for (const [kind, paths] of Object.entries(AS_PATHS)) {
    if (paths.includes(path)) {
      const file = kind === 'oauth' ? 'oauth-authorization-server' : 'openid-configuration';
      return pass(`${AUTH_SERVER}/.well-known/${file}`, new Request(req.url, { method: 'GET', headers: req.headers }), fetchImpl);
    }
  }

  if (path === MCP_PATH) {
    const ours = `${url.origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
    return pass(UPSTREAM, req, fetchImpl, (v, h) => (h === 'www-authenticate' ? v.split(UPSTREAM_METADATA).join(ours) : v));
  }
  return json({ error: 'not found', mcp: `${url.origin}${MCP_PATH}` }, 404);
}

export default { fetch: req => handle(req) };
