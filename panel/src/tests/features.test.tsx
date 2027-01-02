// Ұсыныс ережелері: көшіру ауыстырғышы жоқ (барлық мекемеге міндетті), «Мерзімін ұзартуға рұқсат» пен «Бөліп төлеу» тек features қосулы кезде. Мекеменің өз сыйлығы қозғалмайды.
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ lang: "kk", data: {} as Record<string, unknown> }));
vi.mock("../lib/i18n", () => { const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk); return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c }; });
vi.mock("../lib/api", () => ({ API_BASE: "", ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), errCode: () => "", read: () => null, write: () => {}, onSys: () => () => {}, onForbidden: () => {}, sysState: () => null }));
vi.mock("../lib/venue", async (orig) => ({ ...(await orig<typeof import("../lib/venue")>()),
  useCurrent: () => ({ role: "owner", venue: { id: "v1", name: "Arabica" }, branches: [] }),
  useData: (key: string) => ({ data: st.data[key] ?? null, error: null, loading: false, reload: async () => {}, set: () => {} }) }));
import OfferEdit, { excludesBody } from "../pages/OfferEdit";

const offer = { id: "o1", status: "active", title: "Латте", titleRu: "Латте", about: "", aboutRu: "", composition: "", compositionRu: "", packName: "", packNameRu: "", bonus: "Әр донерге тегін шай", bonusRu: "Чай к каждому донеру", perk: "", perkRu: "", keywords: [], photos: [], regularUnitPrice: 1000, validDays: 30,
  sizes: [{ units: 10, price: 8000, sold: 1 }], rules: { carry: false, extend: false, preorder: true, branches: null, installment: [12] }, soldMonth: 1, stats: { sold: 1, active: 1, used: 0, gross: 8000, revenue: 7200, series: [], growth: null } };
const page = (features?: Record<string, boolean>) => { st.data = { "offer:v1:o1": offer, ...(features ? { features } : {}) };
  return renderToString(<MemoryRouter initialEntries={["/offers/o1"]}><Routes><Route path="/offers/:id" element={<OfferEdit />} /></Routes></MemoryRouter>).replace(/<!-- -->/g, ""); };

for (const lang of ["kk", "ru"]) {
  const carry = lang === "ru" ? "Перенос остатка" : "келесі пакетке көшіру", extend = lang === "ru" ? "Разрешить продление срока" : "Мерзімін ұзартуға рұқсат";
  it(`өшірулі не белгісіз: екі ауыстырғыш та жоқ, мекеменің өз сыйлығы бар (${lang})`, () => {
    st.lang = lang;
    for (const h of [page(), page({ extendFree: false, extendPaid: false, installment: false })]) {
      expect(h).not.toMatch(/Бөліп төлеу|Рассрочка|0·0·/);
      expect(h).not.toContain(carry); expect(h).not.toContain(extend);
      expect(h).toContain(lang === "ru" ? "Предзаказ" : "Алдын ала тапсырыс");
      expect(h).toContain("Әр донерге тегін шай");
    }
  });
  it(`ұзарту қосулы: рұқсат ауыстырғышы қайта шығады, сақталған мәнімен (${lang})`, () => {
    st.lang = lang;
    const h = page({ extendFree: true });
    expect(h).toMatch(new RegExp(`aria-checked="false" aria-label="${extend}"`)); expect(h).not.toContain(carry);
    expect(h).not.toMatch(/Бөліп төлеу|Рассрочка|0·0·/);
  });
  it(`бөліп төлеу қосулы: баптау қайта шығады, сақталған айымен (${lang})`, () => {
    st.lang = lang;
    const h = page({ installment: true });
    expect(h).toContain(lang === "ru" ? "Рассрочка" : "Бөліп төлеу"); expect(h).toContain("0·0·6");
    expect(h.match(/<button[^>]*aria-(?:checked|pressed|selected)="true"[^>]*>0·0·12/)).not.toBeNull();
    expect(h).not.toContain(extend);
  });
}

it("«Не кіреді / не кірмейді» өрістері екі тілде; ескі серверге бос өріс жіберілмейді (Патша, 2026-12-28)", () => {
  st.lang = "kk"; const kk = page();
  expect(kk).toContain("Не кіреді (қазақша)"); expect(kk).toContain("Не кірмейді (орысша)"); expect(kk).toContain("✕");
  st.lang = "ru"; expect(page()).toContain("Что не входит (рус.)");
  const none = { excludes: " ", excludesRu: "", excludesEn: "" };
  expect(excludesBody(none)).toEqual({});
  expect(excludesBody(none, { excludes: "Сусын кірмейді" })).toEqual({ excludes: "", excludesRu: "", excludesEn: "" });
  expect(excludesBody({ excludes: "Сусын кірмейді ", excludesRu: "Напиток не входит", excludesEn: "" })).toEqual({ excludes: "Сусын кірмейді", excludesRu: "Напиток не входит", excludesEn: "" });
});
