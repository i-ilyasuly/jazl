// 2-кезең (46-құжат): panel регрессиялық тестілері (#10, #15d, #16)
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ lang: "kk", orders: [] as unknown[], iiko: null as unknown }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/api", () => ({
  API_BASE: "", ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), errCode: () => "",
  read: () => null, write: () => {}, onSys: () => () => {}, onForbidden: () => {}, sysState: () => null, me: () => ({ firstName: "Асан" }),
}));
vi.mock("../lib/venue", async (orig) => ({
  ...(await orig<typeof import("../lib/venue")>()),
  useCurrent: () => ({ role: "owner", branchId: null, venue: { id: "v1", name: "Dämdi", rating: 4.8, reviews: 12 }, branches: [{ id: "b1", address: "Ерубаев 12" }] }),
  useData: (k: string) => ({ data: k.startsWith("orders:") ? st.orders : k.startsWith("iiko:") ? st.iiko : null, error: null, loading: false, reload: async () => {}, set: () => {} }),
}));
import Orders from "../pages/Orders";

it("#10: Orders.tsx «Дайын» батырмасы >2 сағат қалғанда шықпайды, ≤2 сағатта шығады", () => {
  vi.stubGlobal("location", { search: "" });
  const now = Date.now();
  st.orders = [
    { id: "o-far", no: 1, type: "plan", status: "accepted", scheduledAt: new Date(now + 4 * 3600_000).toISOString(), createdAt: new Date(now).toISOString(), courier: false, title: "КешкіДонер", customer: "Әлі", branch: "Ерубаев 12", branchId: "b1", code: "1111" },
    { id: "o-near", no: 2, type: "plan", status: "accepted", scheduledAt: new Date(now + 90 * 60_000).toISOString(), createdAt: new Date(now).toISOString(), courier: false, title: "ЖақынДонер", customer: "Берік", branch: "Ерубаев 12", branchId: "b1", code: "2222" },
  ];
  const html = renderToString(<MemoryRouter><Orders /></MemoryRouter>).replace(/<!-- -->/g, "");
  expect(html).toContain("КешкіДонер");
  expect(html).toContain("ЖақынДонер");
  // Тек біреуіне («ЖақынДонер») «Готово» / «Дайын» батырмасы шығады
  const readyBtnMatches = html.match(/>Дайын<\/button>/g) ?? [];
  expect(readyBtnMatches.length).toBe(1);
});

it("#15d: Iiko.tsx сақтау коды бос филиал/ұсынысты null ретінде жібереді (фильтрлемейді)", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("./pages/Iiko.tsx", import.meta.url), "utf8");
  expect(src).toContain("branches: s.branches.map((b) => ({ branchId: b.id, terminalGroupId: tg[b.id] || null }))");
  expect(src).toContain("offers: s.offers.map((o) => { if (!prod[o.id]) return { offerId: o.id, productId: null, sizeId: null }");
});

it("#16: Home.tsx сағатты % 24 және апта күнін getUTCDay() арқылы есептейді", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("./pages/Home.tsx", import.meta.url), "utf8");
  expect(src).toContain("timeZone: \"Asia/Almaty\" })) % 24");
  expect(src).toContain("new Date(dayKey(d)).getUTCDay()");
});
