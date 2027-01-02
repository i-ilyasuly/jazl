// Санат 3–4 (48-құжат): admin регрессиялық тесттері (AUD-026, AUD-031, AUD-032, AUD-042, AUD-043)
import { expect, it } from "vitest";
import offerPageSrc from "../pages/OfferPage.tsx?raw";
import settingsSrc from "../pages/Settings.tsx?raw";
import complaintsSrc from "../pages/Complaints.tsx?raw";
import complaintPageSrc from "../pages/ComplaintPage.tsx?raw";
import venuePageSrc from "../pages/VenuePage.tsx?raw";
import pulseSrc from "../pages/Pulse.tsx?raw";

it("AUD-029/032/043: admin i18n жаңа қателер мен локализация хелперлерін қамтиды", async () => {
  if (typeof globalThis.document === "undefined") {
    (globalThis as unknown as { document: { documentElement: { lang: string } } }).document = { documentElement: { lang: "kk" } };
  }
  const { errText, reasonText, staffStatusText } = await import("../lib/i18n");
  expect(errText("main_required")).not.toContain("(main_required)");
  expect(errText("pack_refunding")).not.toContain("(pack_refunding)");
  expect(errText("not_paused")).not.toContain("(not_paused)");
  expect(reasonText("bad_quality", (kk) => kk)).toBe("Сапасы нашар");
  expect(staffStatusText("pending", (_kk, ru) => ru)).toBe("ждёт подтверждения");
});

it("AUD-031: OfferPage барлық өлшемдерді, RU/EN мәтіндерді, таңдаулар мен филиалдарды көрсетеді", () => {
  expect(offerPageSrc).toContain("Барлық өлшемдер");
  expect(offerPageSrc).toContain("o.client?.titleRu");
  expect(offerPageSrc).toContain("o.client?.titleEn");
  expect(offerPageSrc).toContain("o.venueBranches");
  expect(offerPageSrc).toContain("rules.offPeak");
});

it("AUD-042: Settings offPeakMaxDiscount баптауын көрсетеді", () => {
  expect(settingsSrc).toContain('"offPeakMaxDiscount"');
});

it("AUD-026/043: Complaints, ComplaintPage, VenuePage және Pulse түзетулері сақталған", () => {
  expect(complaintsSrc).toContain("complaintHours ?? 24");
  expect(complaintsSrc).toContain("reasonText(x.reason, L)");
  expect(complaintPageSrc).toContain("reasonText(c.reason, L)");
  expect(venuePageSrc).toContain("Adm.log(vid)");
  expect(venuePageSrc).not.toContain("x.target.includes(name)");
  expect(venuePageSrc).toContain("openEdit");
  expect(venuePageSrc).toContain("reasonText(c.reason, L)");
  expect(venuePageSrc).toContain("staffStatusText(m.status, L)");
  expect(venuePageSrc).toContain("new Date(x.closed_until).getTime() > Date.now()");
  expect(pulseSrc).toContain("< 6 сағ");
});
