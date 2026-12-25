// 6-кезең (46-құжат): panel регрессиялық тестілері (#36)
import fs from "node:fs";
import { expect, it } from "vitest";

it("#36: OfferEdit supports 0·0·3, 0·0·6, 0·0·12 and preserves multi-month arrays when untouched", () => {
  const src = fs.readFileSync(new URL("./pages/OfferEdit.tsx", import.meta.url), "utf8");
  expect(src).toContain('["3", "0·0·3"]');
  expect(src).toContain('["6", "0·0·6"]');
  expect(src).toContain('["12", "0·0·12"]');
  expect(src).toContain('f.rules.installment.length > 1 ? "custom" : String(f.rules.installment[0])');
  expect(src).toContain('v === "off" ? null : [Number(v)]');
});
