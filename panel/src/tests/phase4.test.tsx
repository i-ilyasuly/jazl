// 4-кезең (46-құжат): panel регрессиялық тестілері (#27, #29)
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import fs from "node:fs";

const st = vi.hoisted(() => ({ lang: "kk", unread: 2, items: [] as unknown[] }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/theme", () => ({ useTheme: () => "light", toggleTheme: () => {} }));
vi.mock("../lib/api", () => ({
  API_BASE: "", ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), errCode: () => "",
  read: () => null, write: () => {}, onSys: () => () => {}, onForbidden: () => {}, sysState: () => null, me: () => ({ firstName: "Асан", phone: "+77010000000" }),
  signOut: () => {},
}));
vi.mock("../components/ui", async (orig) => ({
  ...(await orig<typeof import("../components/ui")>()),
  useToast: () => vi.fn(),
}));
vi.mock("../lib/venue", async (orig) => ({
  ...(await orig<typeof import("../lib/venue")>()),
  useCurrent: () => ({ role: "owner", branchId: null, venue: { id: "v1", name: "Dämdi", city: "Қарағанды", branchesTotal: 1, logoUrl: null }, branches: [{ id: "b1", address: "Ерубаев 12" }] }),
  useStaffList: () => [{ role: "owner", status: "active", branchId: null, venue: { id: "v1", name: "Dämdi", city: "Қарағанды", branchesTotal: 1, logoUrl: null }, branches: [] }],
  useData: (k: string) => ({
    data: k.startsWith("inbox:") ? { unread: st.unread, items: st.items }
      : k.startsWith("pulse:") ? { now: "2026-12-25T10:00:00Z", counts: { ordersOpen: 0, reviewsUnanswered: 0, complaintsNew: 0 } }
      : null,
    error: null, loading: false, reload: async () => {}, set: () => {},
  }),
}));

import { Shell } from "../shell/Shell";

it("#29: App.tsx reads ?v=<venueId> and Apply.tsx picks approved venue", () => {
  const appSrc = fs.readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  expect(appSrc).toContain('new URLSearchParams(search).get("v")');
  expect(appSrc).toContain("pickVenue(urlVenue)");
  const applySrc = fs.readFileSync(new URL("./pages/Apply.tsx", import.meta.url), "utf8");
  expect(applySrc).toContain("if (a.venueId) pickVenue(a.venueId)");
});

it("#27: Shell renders bell badge when venue inbox has unread messages and Settings notes Push/inbox", () => {
  st.unread = 2;
  const html = renderToString(<MemoryRouter><Shell><div>body</div></Shell></MemoryRouter>);
  expect(html).toContain('class="badge"');
  const shellSrc = fs.readFileSync(new URL("./shell/Shell.tsx", import.meta.url), "utf8");
  expect(shellSrc).toContain("V.inbox(cur.venue.id)");
  expect(shellSrc).toContain("V.readInbox(");
  expect(shellSrc).toContain("q.data.newOrders");
  const settingsSrc = fs.readFileSync(new URL("./pages/Settings.tsx", import.meta.url), "utf8");
  expect(settingsSrc).toContain("Telegram / Push");
  expect(settingsSrc).toContain("push хабарландыруынан");
});
