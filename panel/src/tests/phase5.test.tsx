// 5-кезең (46-құжат): panel регрессиялық тестілері (#32.4, #32.5, #32.6, #32.7, #32.8)
import fs from "node:fs";
import { expect, it } from "vitest";

it("#32.4: OfferEdit renders object reviewNote safely without React #31", () => {
  const src = fs.readFileSync(new URL("./pages/OfferEdit.tsx", import.meta.url), "utf8");
  expect(src).toContain('typeof offer?.reviewNote === "string" ? offer.reviewNote : offer?.reviewNote?.text ?? ""');
  expect(src).not.toContain("{offer.reviewNote}");
});

it("#32.5: Offers, OfferEdit, and Settings respect stoppedByAdmin", () => {
  const offersSrc = fs.readFileSync(new URL("./pages/Offers.tsx", import.meta.url), "utf8");
  expect(offersSrc).toContain("!o.stoppedByAdmin");
  const editSrc = fs.readFileSync(new URL("./pages/OfferEdit.tsx", import.meta.url), "utf8");
  expect(editSrc).toContain("!offer.stoppedByAdmin");
  expect(editSrc).toContain("offer?.stoppedByAdmin");
  const settingsSrc = fs.readFileSync(new URL("./pages/Settings.tsx", import.meta.url), "utf8");
  expect(settingsSrc).toContain("o.status === \"paused\" && !o.stoppedByAdmin");
});

it("#32.6: Settings uploads gallery with kind=gallery and OfferEdit checks hair consent", () => {
  const settingsSrc = fs.readFileSync(new URL("./pages/Settings.tsx", import.meta.url), "utf8");
  expect(settingsSrc).toContain('pick("gallery"');
  expect(settingsSrc).not.toContain('pick("offer"');
  const editSrc = fs.readFileSync(new URL("./pages/OfferEdit.tsx", import.meta.url), "utf8");
  expect(editSrc).toContain("if (hair && !consent)");
});

it("#32.7: Orders scopes requests by venue id and strictly filters branches", () => {
  const src = fs.readFileSync(new URL("./pages/Orders.tsx", import.meta.url), "utf8");
  expect(src).toContain("V.orders(cur.venue.id)");
  expect(src).toContain("V.verify(v, vid)");
  expect(src).toContain("cur.branches.length > 0 && cur.branches.some");
});

it("#32.8: api.ts triggers onForbidden, venue.ts clears 403 cache, Cashier stops polling on 403/404", () => {
  const apiSrc = fs.readFileSync(new URL("./api.ts", import.meta.url), "utf8");
  expect(apiSrc).toContain("onForbidden");
  expect(apiSrc).toContain('path.startsWith("/v1/venue/")');
  const venueSrc = fs.readFileSync(new URL("./venue.ts", import.meta.url), "utf8");
  expect(venueSrc).toContain("onForbidden(");
  expect(venueSrc).toContain("cache.delete(k); setData(null);");
  const cashierSrc = fs.readFileSync(new URL("./pages/Cashier.tsx", import.meta.url), "utf8");
  expect(cashierSrc).toContain("e.status === 403 || e.status === 404");
  expect(cashierSrc).toContain("!o.branches?.length || !branchId || o.branches.includes(branchId)");
});

it("i18n errText covers Phase 5 backend error codes", () => {
  const src = fs.readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");
  for (const code of ["declare_needed", "too_small", "bad_ratio", "duplicate", "admin_stopped", "other_branch", "branch_has_exclusive_offers"]) {
    expect(src).toContain(`${code}: [`);
  }
});
