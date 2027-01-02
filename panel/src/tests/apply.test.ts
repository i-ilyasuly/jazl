// Мекеме өтінімі: серверге не жіберіледі және экранда не толмаған болып саналады
import { expect, it } from "vitest";
import { clean, localMissing } from "../pages/applyData";

it("жарты жазылған филиал серверге жіберілмейді, қалғаны қиылып барады", () => {
  expect(clean({ name: "A", branches: [{ address: " Абай, 1 ", open: "09:00", close: "22:00" }, { address: "Аб", open: "09:00", close: "22:00" }] })).toEqual({ name: "A", branches: [{ address: "Абай, 1", open: "09:00", close: "22:00" }] });
  expect(clean({ name: "A" })).toEqual({ name: "A" });
});
it("босатылған сан өрістері мен бос мекенжай — «филиалдар» толмаған", () => {
  const full = { opened: "2024-01", rating2gis: 4.7, monthlyRevenue: 0, branches: [{ address: "Абай, 1", open: "09:00", close: "22:00" }] };
  expect(localMissing(full)).toEqual([]);
  expect(localMissing({ ...full, rating2gis: undefined })).toEqual(["branches"]);
  expect(localMissing({ ...full, branches: [{ address: "", open: "09:00", close: "22:00" }] })).toEqual(["branches"]);
});
