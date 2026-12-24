// Telegram арқылы кіру — бот жолы (auth.ts /auth/telegram/link): кілт алынады, бот «Иә, кіремін» растауы дерекқорда жасалады
import type { Pool } from "pg";
type App = { request: (path: string, init?: RequestInit) => Response | Promise<Response> };
const J = (body: object, headers: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

/** Расталған кілт: одан әрі /auth/telegram/link/poll (кіру) не /me/identities/telegram/poll (байлау) */
export async function tgToken(app: App, pool: Pool, u: { id: number; first_name: string; username?: string }): Promise<string> {
  const { token } = (await (await app.request("/v1/auth/telegram/link", { method: "POST" })).json()) as { token: string };
  await pool.query("update app.tg_logins set tg_user = $2::jsonb, confirmed_at = now() where token_hash = encode(sha256($1::bytea), 'hex')", [token, JSON.stringify({ last_name: null, username: null, ...u })]);
  return token;
}
export const tgSignIn = async (app: App, pool: Pool, u: { id: number; first_name: string; username?: string }, client: object) => app.request("/v1/auth/telegram/link/poll", J({ token: await tgToken(app, pool, u), client }));
export const tgAttach = async (app: App, pool: Pool, u: { id: number; first_name: string; username?: string }, headers: Record<string, string>) => app.request("/v1/me/identities/telegram/poll", J({ token: await tgToken(app, pool, u) }, headers));
