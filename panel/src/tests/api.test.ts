// Panel API: transient (502/429/network) refresh қателерінде кассирді шығармайды, тек 401/400 кезінде ғана signOut().
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, session, signIn, type Tokens } from "../lib/api";

const T: Tokens = {
  accessToken: "acc-1",
  accessExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
  refreshToken: "ref-1",
  refreshExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
};
const U = { id: "u1", firstName: "Кассир", lastName: null, username: "cash", photoUrl: null };
const resp = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("panel api refresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn(T, U);
  });

  it("502, 429 және желі үзілгенде сессияны өшірмейді", async () => {
    for (const mode of ["502", "429", "net"] as const) {
      signIn(T, U);
      vi.stubGlobal("fetch", vi.fn(async (url: string) => {
        if (String(url).endsWith("/v1/auth/refresh")) {
          if (mode === "net") throw new TypeError("offline");
          return resp(Number(mode), { ok: false, error: "temp" });
        }
        return resp(401, { ok: false, error: "unauthorized" });
      }));
      await expect(api("/v1/me")).rejects.toMatchObject({ code: "network" });
      expect(session()?.refreshToken).toBe("ref-1");
    }
  });

  it("401 болса сессияны өшіріп, session_expired береді", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).endsWith("/v1/auth/refresh")) return resp(401, { ok: false, error: "refresh_revoked" });
      return resp(401, { ok: false, error: "unauthorized" });
    }));
    await expect(api("/v1/me")).rejects.toMatchObject({ status: 401, code: "session_expired" });
    expect(session()).toBeNull();
  });
});
