import { expect, it } from "vitest";
import { channelName } from "../lib/channels";

const kk = (a: string) => a, ru = (_: string, b: string) => b;
it("арна атауы: жарнама, жапсырма (мекеме атымен), сілтемесіз", () => {
  expect(channelName({ channel: "ad_tg1" }, kk)).toBe("Жарнама · tg1");
  expect(channelName({ channel: "b_A1B2C3", name: "Coffee Lab" }, ru)).toBe("Наклейка · Coffee Lab");
  expect(channelName({ channel: "b_A1B2C3", name: null }, kk)).toBe("Жапсырма · A1B2C3");
  expect(["app", "direct", "белгісіз", "gift"].map((channel) => channelName({ channel }, kk))).toEqual(["Сілтемесіз", "Сілтемесіз", "Белгісіз", "gift"]);
});
