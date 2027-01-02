// Клиент қайдан келді (users.source / source_ref, 0030): тек аккаунт АЛҒАШ ашылғанда жазылады, кейін өзгермейді.
//   ad_<код> — жарнама сілтемесі (<API>/app/ad_<код>: Telegram чат, блогер, парақша …) → source «ad», ref — код;
//   b_<код>  — мекеме жапсырмасы (<API>/b/<код>) → source «b», ref — филиалдың жапсырма коды;
//   басқасы не белгісіз — «app» (сілтемесіз келді).
// Қосымша мұны сұраудың ішінде емес, тақырыпшада жібереді: кіру сұрауы қатаң тексеріледі (.strict()), сондықтан жаңа қосымша
// әлі жаңармаған серверге кіре алмай қалмасын. Тақырыпшаға сенбейміз: тек осы екі пішін қабылданады, қалғаны еленбейді.
export const SOURCE_HEADER = "X-Medeo-Source";
export type UserSource = { source: "ad" | "b" | "app"; sourceRef: string | null };

export function parseSource(raw: string | null | undefined): UserSource {
  const s = (raw ?? "").trim();
  const ad = /^ad_([A-Za-z0-9][\w-]{0,59})$/.exec(s);
  if (ad) return { source: "ad", sourceRef: ad[1].toLowerCase() }; // TG1 мен tg1 — бір жарнама
  const b = /^b_([A-Za-z0-9]{4,8})$/.exec(s);
  if (b) return { source: "b", sourceRef: b[1].toUpperCase() };
  return { source: "app", sourceRef: null };
}
/** Сілтеменің кілтінде көз бар ма: Google Play сілтемесіне қосамыз (referrer), орнатқаннан кейін қосымша соны оқиды */
export const sourceKey = (start: string): string | null => { const x = parseSource(start); return x.sourceRef ? `${x.source}_${x.sourceRef}` : null; };
