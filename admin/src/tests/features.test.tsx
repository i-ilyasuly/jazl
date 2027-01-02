// Қосымша мүмкіндіктер (settings.features): өшірулі кезде «Басқаруда» сыйлық пен бонус көрінбейді, қосулы кезде бұрынғыдай тұрады. Екі тілде.
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const st = vi.hoisted(() => ({ lang: "kk", data: {} as Record<string, unknown> }));
vi.mock("../lib/i18n", () => { const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk); return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c }; });
vi.mock("../lib/theme", () => ({ useTheme: () => "light", setTheme: () => {} }));
vi.mock("../lib/api", () => ({ ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), download: vi.fn(), errCode: () => "", errBody: () => ({}) }));
vi.mock("../lib/data", async (orig) => {
  const real = await orig<typeof import("../lib/data")>();
  const useData = (key: string) => ({ data: st.data[key] ?? null, error: null, loading: false, reload: async () => {}, set: () => {} });
  return { ...real, useData, useFeatureOn: (k: string) => (useData("settings").data as { settings: { features?: Record<string, boolean> } } | null)?.settings.features?.[k] === true };
});
import Settings from "../pages/Settings";
import PackPage from "../pages/PackPage";
import Clients from "../pages/Clients";
import Analytics from "../pages/Analytics";

const WORDS = /сыйл|подар|бонус|bonus|gift/i;
const settings = (features?: Record<string, boolean>) => ({ settings: { maintenance: false, maintenanceText: "Жұмыс", moderation: true, graceDays: 3, complaintHours: 24, maxDiscount: 50, refusedPauseAt: 5, ...(features ? { features } : {}) }, defaults: {}, feePct: 10, paymentsMode: "test" });
const pack = { id: "p1", ref: "MD-1", title: "Латте", unitName: "кофе", units: 1, left: 0, total: 10, validUntil: "2026-12-20T00:00:00Z", status: "expired", customer: "Айгерім С.", venue: "Arabica", venueId: "v1", unitPrice: 800, pricePaid: 8000, createdAt: "2026-11-20T00:00:00Z", method: "card",
  timeline: ["burn", "carry_out", "carry_in", "carry_back", "bonus"].map((type) => ({ type, at: "2026-12-23T00:00:00Z", units: 2, redemptionId: null, cancelled: false, address: null, cashier: null, venueAmount: null, fee: null, days: null })) };
const OFF = { gifts: false, bonus: false, extendPaid: false, extendFree: false, installment: false };
const ON = { gifts: true, bonus: true, extendPaid: true, extendFree: true, installment: true };
const html = (el: ReactElement, at = "/") => renderToString(<MemoryRouter initialEntries={[at]}><Routes><Route path="/clients/:id" element={el} /><Route path="*" element={el} /></Routes></MemoryRouter>).replace(/<!-- -->/g, "");
beforeEach(() => { st.data = { settings: settings(OFF), "pack:p1": pack, "pilot:30": { gifts: { value: 12, grade: "pass" } } }; });

for (const lang of ["kk", "ru"]) {
  it(`өшірулі: пакет беті, клиенттер, пилот — сыйлық пен бонус жоқ, қолмен ұзарту бар (${lang})`, () => {
    st.lang = lang;
    const p = html(<PackPage />, "/clients/p1");
    expect(p).not.toMatch(WORDS);
    expect(p).toContain(lang === "ru" ? "Продлить" : "Ұзарту");
    expect(p).toContain(lang === "ru" ? "Остаток сгорел" : "Қалдық күйді");
    expect(p).not.toMatch(/carry_|burn/);
    expect(html(<Clients />)).not.toMatch(WORDS);
    expect(html(<Analytics />)).not.toMatch(WORDS);
  });
  it(`қосулы: «Бонус беру» мен сыйлық үлесі орнында (${lang})`, () => {
    st.lang = lang; st.data.settings = settings(ON);
    expect(html(<PackPage />, "/clients/p1")).toContain(lang === "ru" ? "Начислить бонус" : "Бонус беру");
    expect(html(<Clients />)).toMatch(/бонус/);
    expect(html(<Analytics />)).toContain(lang === "ru" ? "Доля подарков" : "Сыйлық үлесі");
  });
  it(`Баптаулар: бес қосқыш, күйі сервердегідей (${lang})`, () => {
    st.lang = lang; st.data.settings = settings({ ...OFF, bonus: true });
    const names = lang === "ru" ? ["Подарки", "Бонус Medeo", "Платное продление", "Бесплатное продление", "Рассрочка"] : ["Сыйлау", "Medeo бонусы", "Ақылы ұзарту", "Тегін ұзарту", "Бөліп төлеу"];
    const h = html(<Settings />);
    expect(names.map((n) => h.match(new RegExp(`aria-checked="(true|false)" aria-label="${n}"`))?.[1])).toEqual(["false", "true", "false", "false", "false"]);
    // Серверде әлі жоқ қосқыш көрсетілмейді (панель серверден бұрын жаңарса)
    const { installment: _, ...old } = OFF; st.data.settings = settings(old);
    expect(html(<Settings />)).not.toContain(names[4]); expect(html(<Settings />)).toContain(names[0]);
  });
}
it("ескі сервер (features жоқ): қосқыш карточкасы шықпайды, бәрі өшірулі", () => {
  st.lang = "kk"; st.data.settings = settings();
  expect(html(<Settings />)).not.toContain("Қосымша мүмкіндіктер");
  expect(html(<PackPage />, "/clients/p1")).not.toMatch(WORDS);
});
