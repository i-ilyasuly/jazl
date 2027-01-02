// H5 (2026-12-06): мобильге қатысты бэкенд шаралары
import { describe, expect, it } from "vitest";
import { PIN_TOKEN_TTL } from "../../src/routes/pin.js";
import { normalizePhone } from "../../src/auth/native.js";

describe("H5", () => {
  it("A7: PIN токені 3 минут", () => expect(PIN_TOKEN_TTL).toBe(180));
  it("A4: OTP тек ҚР ұялы нөміріне (+7 7xx)", () => {
    expect(normalizePhone("8 701 234 56 78")).toBe("+77012345678");
    expect(normalizePhone("+7 495 123 45 67")).toBeNull(); // Ресей қалалық
    expect(normalizePhone("+44 7700 900123")).toBeNull();
  });
});
