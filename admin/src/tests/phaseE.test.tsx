// E-кезең (47-құжат): admin регрессиялық тестілері (№33, №34.15)
import { expect, it } from "vitest";
import pulseSrc from "../pages/Pulse.tsx?raw";
import venuePageSrc from "../pages/VenuePage.tsx?raw";
import settingsSrc from "../pages/Settings.tsx?raw";
import photosSrc from "../pages/Photos.tsx?raw";
import shellSrc from "../shell/Shell.tsx?raw";

it("№33 & №34.15: Pulse.tsx 20 мин шегін және photo review жолын көрсетеді", () => {
  expect(pulseSrc).toContain("20 * 60_000");
  expect(pulseSrc).not.toContain("15 * 60_000");
  expect(pulseSrc).toContain("a.photos > 0");
  expect(pulseSrc).toContain('to: "/photos"');
});

it("№33: VenuePage.tsx 100% шегін және иесіне ғана Telegram хабарын көрсетеді", () => {
  expect(venuePageSrc).toContain("100%-ға жеткенде");
  expect(venuePageSrc).not.toContain("90%-ға жеткенде");
  expect(venuePageSrc).toContain("Мекеме иесіне Telegram арқылы барады.");
  expect(venuePageSrc).not.toContain("басқарушыларға Telegram");
});

it("№33 & №34.15: Settings.tsx payFail қосқышын жасырады, Photos.tsx кэшті тазалайды, Shell.tsx чек № іздейді", () => {
  expect(settingsSrc).not.toContain('"payFail"');

  expect(photosSrc).toContain('import { dropCache, useData, when } from "../lib/data"');
  expect(photosSrc).toContain('dropCache("photos:")');
  expect(photosSrc).toContain('dropCache("attention")');
  expect(photosSrc).toContain('dropCache("pulse:")');
  expect(photosSrc).toContain('dropCache("offers:")');

  expect(shellSrc).toContain("чек №");
  expect(shellSrc).not.toContain("Клиент, пакет, телефон");
});
