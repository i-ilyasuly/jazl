// 1-кезең (46-құжат, 1.2): Кассир экранында аяқталған (бірақ белсенді пакеті бар) ұсыныс көрінеді, пакеті жоқ аяқталғаны жасырылады, паузадағысы белгіленеді.
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ lang: "kk", offers: [] as unknown[] }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/api", () => ({ API_BASE: "", ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), errCode: () => "", read: () => null, write: () => {}, onSys: () => () => {}, onForbidden: () => {}, sysState: () => null }));
vi.mock("../lib/venue", async (orig) => ({
  ...(await orig<typeof import("../lib/venue")>()),
  useCurrent: () => ({ role: "cashier", branchId: "b1", venue: { id: "v1", name: "Dämdi" }, branches: [{ id: "b1", address: "Ерубаев 12" }] }),
  useData: () => ({ data: st.offers, error: null, loading: false, reload: async () => {}, set: () => {} }),
}));
import Cashier from "../pages/Cashier";

const base = { slug: "s", kind: "food", unitName: "донер", sold: 5, validDays: 30, photo: null, sizes: [4], fromPrice: 6000, unitPrice: 1500 };

for (const lang of ["kk", "ru"] as const) {
  it(`касса: ended+activePacks>0 көрінеді, ended+0 жасырылады, paused белгіленеді (${lang})`, () => {
    st.lang = lang;
    st.offers = [
      { ...base, id: "o1", title: "Белсенді", status: "active", activePacks: 2 },
      { ...base, id: "o2", title: "Паузадағы", status: "paused", activePacks: 0 },
      { ...base, id: "o3", title: "ПакетіБарАяқталған", status: "ended", activePacks: 3 },
      { ...base, id: "o4", title: "БосАяқталған", status: "ended", activePacks: 0 },
    ];
    const html = renderToString(<MemoryRouter><Cashier /></MemoryRouter>).replace(/<!-- -->/g, "");
    expect(html).toContain("Белсенді");
    expect(html).toContain("Паузадағы");
    expect(html).toContain(lang === "ru" ? "На паузе" : "Паузада");
    expect(html).toContain("ПакетіБарАяқталған");
    expect(html).toContain(lang === "ru" ? "Завершено · есть активные пакеты" : "Аяқталған · белсенді пакеті бар");
    expect(html).not.toContain("БосАяқталған");
  });
}
