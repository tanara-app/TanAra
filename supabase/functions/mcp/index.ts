/*
  TanAra's MCP server (MCP.md): a remote Model Context Protocol endpoint a member connects their own AI
  assistant to (Claude, ChatGPT, any MCP client), so it can read and log in their TanAra account.

    https://whmzjvmeyxdoqjtkukix.supabase.co/functions/v1/mcp

  Sign-in is OAuth 2.1 through Supabase Auth's OAuth server: a request without a token gets 401 with a
  WWW-Authenticate header pointing at this function's protected-resource metadata, which names Supabase
  Auth as the authorization server; the client registers itself there (dynamic registration), the member
  signs in and approves on the app's consent page (oauth.html), and every request then carries the member's
  access token. That token is used as is against the database, so RLS keeps each member to their own rows.
  A normal session token of the app works too (for testing with a header).

  Deployed with verify_jwt off: the 401 that starts the sign-in must come from here, with its header; the
  token is checked below instead (auth.getUser, which also refuses a revoked session).
  Logic: server.js (the protocol) and tools.js (the tools), both plain JS that tests/mcp.test.js runs in Node.
*/
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { handleBody, SERVER_INFO } from "./server.js";
import { supabaseDb } from "./db.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const RESOURCE = `${SUPABASE_URL}/functions/v1/mcp`;
const METADATA = `${RESOURCE}/.well-known/oauth-protected-resource`;
const MAX_BODY = 1_000_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", ...extra } });

// RFC 9728: where this resource's tokens come from. Supabase Auth publishes the rest
// (/.well-known/oauth-authorization-server/auth/v1: endpoints, registration, PKCE).
const protectedResource = () => ({
  resource: RESOURCE,
  authorization_servers: [`${SUPABASE_URL}/auth/v1`],
  bearer_methods_supported: ["header"],
  scopes_supported: ["openid", "email", "profile"],
  resource_name: SERVER_INFO.title,
  resource_documentation: "https://github.com/tanara-app/TanAra/blob/main/MCP.md",
});

const unauthorized = (why?: string) =>
  json(
    { error: why ? "invalid_token" : "unauthorized", error_description: why || "Sign in to TanAra to use this server." },
    401,
    { "WWW-Authenticate": `Bearer realm="tanara", resource_metadata="${METADATA}"${why ? `, error="invalid_token", error_description="${why}"` : ""}` },
  );

// One line per tool call in the function's logs: which tool, for whom (the start of the id), how long, ok or not.
// Every caller at once: only short strings, numbers and booleans get through; ours go last so nothing overwrites them.
const clean = (x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).flatMap(([k, v]) =>
  typeof v === "string" ? [[k.slice(0, 32), v.slice(0, 160)]]
  : typeof v === "number" || typeof v === "boolean" || v === null ? [[k.slice(0, 32), v]] : []));
const logger = (user: string, client: string | null) => (x: Record<string, unknown>) =>
  console.log(JSON.stringify({ ...clean(x), mcp: true, user: user.slice(0, 8), client }));

function claims(token: string): Record<string, unknown> {
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return {}; }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (url.pathname.endsWith("/.well-known/oauth-protected-resource")) return json(protectedResource());

  // A GET on the endpoint is how a client asks for a server-sent event stream; this server sends none.
  if (req.method === "GET" || req.method === "DELETE") return json({ error: "method not allowed" }, 405, { Allow: "POST" });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, { Allow: "POST" });

  // A version newer than ours is not refused: initialize answers with the newest we speak and the client goes on with
  // it. (Refusing it made Claude's first message of every connection fail with 400 before it retried, 2026-12-01.)
  const version = req.headers.get("mcp-protocol-version");
  if (version && !/^\d{4}-\d{2}-\d{2}$/.test(version)) return json({ error: `bad MCP-Protocol-Version ${version}` }, 400);

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return unauthorized();
  const sb = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return unauthorized("The token is not valid or has expired.");

  const text = await req.text();
  if (text.length > MAX_BODY) return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }

  const client = (claims(token).client_id as string) || null;
  const out = await handleBody(body, { db: supabaseDb(sb), now: new Date(), log: logger(user.id, client), client });
  return out === null ? new Response(null, { status: 202, headers: CORS }) : json(out);
});
