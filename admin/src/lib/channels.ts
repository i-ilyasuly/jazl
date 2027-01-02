/** Арнаның адам оқитын атауы: ad_<код> — жарнама (кодты өзіміз қоямыз), b_<код> — мекеменің жапсырмасы, app / direct — сілтемесіз келді */
export const channelName = (x: { channel: string; name?: string | null }, L: (kk: string, ru: string) => string): string => {
  const c = String(x.channel);
  if (c.startsWith("ad_")) return `${L("Жарнама", "Реклама")} · ${c.slice(3)}`;
  if (c.startsWith("b_")) return `${L("Жапсырма", "Наклейка")} · ${x.name ?? c.slice(2)}`;
  if (c === "app" || c === "direct") return L("Сілтемесіз", "Без ссылки");
  return c === "белгісіз" ? L("Белгісіз", "Неизвестно") : c;
};
