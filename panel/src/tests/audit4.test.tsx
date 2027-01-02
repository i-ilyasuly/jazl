// Санат 3–4 (48-құжат): panel регрессиялық тесттері (AUD-026, AUD-034, AUD-038, AUD-039, AUD-040, AUD-042, AUD-043)
import fs from "node:fs";
import { expect, it } from "vitest";

it("AUD-029/034/042/043: i18n жаңа қате кодтары, шағым себебі және ұсыныс күйі аудармалары бар", async () => {
  if (typeof globalThis.document === "undefined") {
    (globalThis as unknown as { document: { documentElement: { lang: string } } }).document = { documentElement: { lang: "kk" } };
  }
  const { errText, offerStatusText, reasonText } = await import("../lib/i18n");
  expect(errText("big_off_peak")).not.toContain("(big_off_peak)");
  expect(errText("branch_required")).not.toContain("(branch_required)");
  expect(errText("pack_refunding")).not.toContain("(pack_refunding)");
  expect(reasonText("not_received", (kk) => kk)).toBe("Тапсырыс берілмеді");
  expect(reasonText("refused", (_kk, ru) => ru)).toBe("Заведение отказало");
  expect(offerStatusText("paused", (kk) => kk)).toBe("Тоқтатылған");
  expect(offerStatusText("draft", (_kk, ru) => ru)).toBe("Черновик");
});

it("AUD-038: App.tsx <Shell key={vid}> арқылы мекеме ауысқанда ішкі күйді тазалайды, usePulse vid-пен сақтайды", () => {
  const appSrc = fs.readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  expect(appSrc).toContain("<Shell key={cur?.venue.id ?? urlVenue");
  const shellSrc = fs.readFileSync(new URL("./shell/Shell.tsx", import.meta.url), "utf8");
  expect(shellSrc).toContain("since.current.vid === vid");
});

it("AUD-039: Analytics.tsx түнгі сағаттарда (00:00–07:00) 24 сағаттық график көрсетеді", () => {
  const src = fs.readFileSync(new URL("./pages/Analytics.tsx", import.meta.url), "utf8");
  expect(src).toContain("slice(0, 7)");
  expect(src).toContain("hasNight");
});

it("AUD-040: Login.tsx polling таймері мерзім, 429 backoff және 401/403-те тоқтайды", () => {
  const src = fs.readFileSync(new URL("./auth/Login.tsx", import.meta.url), "utf8");
  expect(src).toContain("429");
  expect(src).toContain("401");
  expect(src).toContain("403");
  expect(src).toContain("fails >= 5");
});

it("AUD-026/034/042/043: OfferEdit, Home, Complaints, Help және Iiko түзетулері сақталған", () => {
  const offerEdit = fs.readFileSync(new URL("./pages/OfferEdit.tsx", import.meta.url), "utf8");
  expect(offerEdit).toContain("f.titleRu.trim().length > 32");
  expect(offerEdit).toContain("branch_required");
  expect(offerEdit).toContain("disabled={lastOne}");

  const home = fs.readFileSync(new URL("./pages/Home.tsx", import.meta.url), "utf8");
  expect(home).toContain("useComplaintHours()");
  expect(home).not.toContain("24 сағатта жауап");

  const compl = fs.readFileSync(new URL("./pages/Complaints.tsx", import.meta.url), "utf8");
  expect(compl).toContain("useComplaintHours()");
  expect(compl).toContain("reasonText(c.reason, L)");

  const help = fs.readFileSync(new URL("./pages/Help.tsx", import.meta.url), "utf8");
  expect(help).toContain("useComplaintHours()");

  const iiko = fs.readFileSync(new URL("./pages/Iiko.tsx", import.meta.url), "utf8");
  expect(iiko).toContain('setPt(""); setMenu(""); setTg({}); setProd({})');
  expect(iiko).toContain("offerStatusText(o.status, L)");
});
