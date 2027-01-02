// E-кезең (47-құжат): panel регрессиялық тестілері (№33, №34.15)
import fs from "node:fs";
import { expect, it, vi } from "vitest";
vi.mock("../lib/i18n", () => ({ useL: () => (kk: string) => kk, errText: (c: string) => c }));
import { discountPct } from "../pages/OfferEdit";

it("№33: discountPct IEEE-754 қатесінсіз бүтін пайызды дәл есептейді", () => {
  expect(discountPct(9040, 10000)).toBe(9);
  expect(discountPct(9000, 10000)).toBe(10);
  expect(discountPct(900, 1000)).toBe(10);
  expect(discountPct(5000, 0)).toBe(0);
});

it("№33: Settings.tsx offerEnding жасырады, daily тек owner-ге, orderFailed кассирге жасырылады, pausedByVenue сақталады", () => {
  const src = fs.readFileSync(new URL("./pages/Settings.tsx", import.meta.url), "utf8");
  expect(src).not.toContain('"offerEnding"');
  expect(src).toContain('role !== "cashier"');
  expect(src).toContain('"orderFailed"');
  expect(src).toContain('role === "owner"');
  expect(src).toContain('"daily"');
  expect(src).toContain('o.status === "paused" && !o.stoppedByAdmin && o.pausedByVenue');
  expect(src).toContain("disabled={busy || (!paused && !hasActive)}");
});

it("№34.15: Home, History және Cashier кассир рөлінде ақша бағандары мен өрістерін жасырады", () => {
  const homeSrc = fs.readFileSync(new URL("./pages/Home.tsx", import.meta.url), "utf8");
  expect(homeSrc).toContain("showMoney = true");
  expect(homeSrc).toContain("showMoney={!cashier}");
  expect(homeSrc).toContain("showMoney && u.venueAmount != null ? money(u.venueAmount)");
  expect(homeSrc).toContain('{!cashier && <div><span className="t-label">{L("Бүгінгі табыс"');

  const histSrc = fs.readFileSync(new URL("./pages/History.tsx", import.meta.url), "utf8");
  expect(histSrc).toContain('cur.role !== "cashier" && d.summary.amount != null');
  expect(histSrc).toContain('showMoney={cur.role !== "cashier"}');
  expect(histSrc).toContain("d.truncated");

  const cashierSrc = fs.readFileSync(new URL("./pages/Cashier.tsx", import.meta.url), "utf8");
  expect(cashierSrc).toContain("p.venueAmount != null ? [[L(\"Мекемеге\"");
});
