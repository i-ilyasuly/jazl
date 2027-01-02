// D-кезең (47-құжат №20): MoneyTab алғашқы аударым кезеңі (from) мен ішінара аударым қалдығын («Қалдықты жазу») көрсетеді.
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { VenueFull } from "../lib/adm";

const st = vi.hoisted(() => ({ lang: "kk", data: {} as Record<string, unknown> }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/api", () => ({ ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), download: vi.fn(), errCode: () => "", errBody: () => ({}) }));
vi.mock("../lib/data", async (orig) => {
  const real = await orig<typeof import("../lib/data")>();
  const useData = (key: string) => ({ data: st.data[key] ?? null, error: null, loading: false, reload: async () => {}, set: () => {} });
  return { ...real, useData };
});

import { MoneyTab } from "../pages/VenuePage";

const venue = { id: "v1", name: "Dämdi", kind: "coffee", kindName: "Кофе", city: "karaganda", status: "active" } as VenueFull;

beforeEach(() => {
  st.lang = "kk";
  st.data = {
    "payouts:v1": {
      balance: { earned: 18000, paid: 10000, due: 8000, paidThrough: "2026-12-24" },
      payouts: [{ id: "p1", amount: 10000, from: "2026-12-10", to: "2026-12-24", paidAt: "2026-12-25", ref: "ПП-1", note: null, payeeId: "pe1" }],
      suggest: { from: "2026-12-25", to: "2026-12-25", amount: 0 },
      groups: [
        {
          payee: { id: "pe1", legalName: "ЖШС Dämdi", bin: "123456789012", iban: "KZ00", bank: null, contractNo: null, isMain: true },
          branches: [{ id: "b1", address: "Абай 1" }],
          earned: 18000, paid: 10000, due: 8000, paidThrough: "2026-12-24",
          suggest: { from: "2026-12-10", to: "2026-12-24", amount: 0 },
          remainder: { from: "2026-12-10", to: "2026-12-24", amount: 8000 },
        },
      ],
    },
    "payees:v1": { payees: [], branches: [] },
  };
});

it("№20: MoneyTab алғашқы from күнін, қалдық сомасын және «Қалдықты жазу» батырмасын көрсетеді", () => {
  const html = renderToString(<MemoryRouter><MoneyTab v={venue} /></MemoryRouter>).replace(/<!-- -->/g, "");
  expect(html).toContain("2026-12-10 — 2026-12-24");
  expect(html).toContain("Аударым қалдығы");
  expect(html).toContain("Қалдықты жазу");
  expect(html).toContain("8");
});
