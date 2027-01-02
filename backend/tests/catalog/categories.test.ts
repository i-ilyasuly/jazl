// Панельдегі санаттар тізімі сервердікімен бірдей болуы керек: әйтпесе ұсыныс клиенттің сүзгісінен шықпайды
import { expect, it } from "vitest";
import { CATEGORIES } from "../../src/core/categories.js";
import { CATEGORIES as PANEL } from "../../../panel/src/lib/categories.js";

it("панель мен сервердің санаттары бірдей", () => {
  for (const [kind, list] of Object.entries(CATEGORIES)) expect(PANEL[kind], kind).toEqual(list.map((c) => [c.kk, c.ru]));
  expect(Object.keys(PANEL)).toEqual(Object.keys(CATEGORIES));
});
