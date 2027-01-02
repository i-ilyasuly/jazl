// A-кезең (47-құжат №5): pending (>15 мин) қайтаруда «Қайта жіберу» белсенді және hasPendingPack барда «Пакетті босату» көрсетіледі
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ lang: "kk" }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/api", () => ({ ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), download: vi.fn(), errCode: () => "", errBody: () => ({}) }));

import { Failed } from "../pages/Money";

it("№5: pending >15 мин жолында «Қайта жіберу» өшірулі емес және hasPendingPack барда «Пакетті босату» шығады", () => {
  st.lang = "kk";
  const html = renderToString(
    <Failed
      q={{
        data: [
          { id: "p1", amount: 6000, status: "pending", reason: null, at: "2026-12-25T10:00:00Z", hasPendingPack: true, customer: "Арман А." },
          { id: "p2", amount: 3000, status: "failed", reason: "declined", at: "2026-12-25T10:05:00Z", hasPendingPack: false, customer: "Әсем Б." },
        ],
        error: null,
        reload: async () => {},
      }}
    />,
  ).replace(/<!-- -->/g, "");

  expect(html).toContain("Қайта жіберу");
  expect(html).toContain("Пакетті босату");
  expect(html).not.toContain('disabled=""');
  expect((html.match(/Пакетті босату/g) ?? [])).toHaveLength(1);
});
