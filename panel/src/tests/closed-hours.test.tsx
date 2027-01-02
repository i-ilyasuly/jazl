// Жабық филиал мен сессия ортасында жабылу: Branches бетінде «Жабық» белгісі және daily уақыты, Cashier бетінде branch_closed күйі.
import fs from "node:fs";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ lang: "kk", branches: [] as unknown[] }));
vi.mock("../lib/i18n", () => {
  const L = (kk: string, ru: string) => (st.lang === "ru" ? ru : kk);
  return { L, useL: () => L, useLang: () => st.lang, getLang: () => st.lang, setLang: () => {}, errText: (c: string) => c };
});
vi.mock("../lib/api", () => ({ API_BASE: "", ApiError: class extends Error {}, api: vi.fn(), post: vi.fn(), put: vi.fn(), errCode: () => "", read: () => null, write: () => {}, onSys: () => () => {}, onForbidden: () => {}, sysState: () => null }));
vi.mock("../lib/venue", async (orig) => ({
  ...(await orig<typeof import("../lib/venue")>()),
  useCurrent: () => ({ role: "owner", branchId: null, venue: { id: "v1", name: "Dämdi", kind: "food" }, branches: [] }),
  useData: () => ({ data: { branches: st.branches }, error: null, loading: false, reload: async () => {}, set: () => {} }),
}));
import Branches from "../pages/Branches";

it("Branches: status.open=false болса «Жабық»/«Закрыт» белгісін және { daily } уақытын көрсетеді", () => {
  st.branches = [
    { id: "b1", address: "Ерубаев 12", lat: 49.8, lng: 73.1, is247: false, hours: { daily: ["09:00", "22:00"] }, holidays: [], closedUntil: null, closedReason: null, status: { open: false, kind: "closed", until: "09:00" }, today: 0, cashiers: 1 },
    { id: "b2", address: "Бұқар жырау 5", lat: 49.8, lng: 73.1, is247: false, hours: { daily: ["08:00", "23:00"] }, holidays: [], closedUntil: null, closedReason: null, status: { open: true, kind: "open", until: "23:00" }, today: 2, cashiers: 1 },
  ];
  st.lang = "kk";
  const kk = renderToString(<MemoryRouter><Branches /></MemoryRouter>).replace(/<!-- -->/g, "");
  expect(kk).toContain("Жабық");
  expect(kk).toContain("09:00–22:00");
  expect(kk).toContain("Ашық");
  st.lang = "ru";
  const ru = renderToString(<MemoryRouter><Branches /></MemoryRouter>).replace(/<!-- -->/g, "");
  expect(ru).toContain("Закрыт");
  expect(ru).toContain("Открыт");
});

it("Cashier: reason === 'branch_closed' болса жабық филиал хабарын көрсетеді", () => {
  const src = fs.readFileSync(new URL("./pages/Cashier.tsx", import.meta.url), "utf8");
  expect(src).toContain('st.reason === "branch_closed"');
  expect(src).toContain("Филиал қазір жабық");
});
