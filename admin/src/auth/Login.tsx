// Кіру (Figma «Басқару · Кіру»): 1) Telegram бот арқылы растау (кез келген доменде жұмыс істейді) → 2) PIN (алғаш — 6 таңбалы PIN орнату).
// Тек ADMIN_IDS тізіміндегі аккаунт кіре алады. 3 қате PIN → 15 минут құлып. Токен 4 сағат, тек осы терезеде.
import { useEffect, useRef, useState } from "react";
import { Lock, Moon, Send, ShieldCheck, Sun } from "lucide-react";
import { errBody, errCode, linkCheck, linkStart, signIn, type LinkStart } from "../lib/api";
import { errText, setLang, useLang, useL } from "../lib/i18n";
import { toggleTheme, useTheme } from "../lib/theme";
import { hm } from "../lib/data";

type Step = { s: "start" } | { s: "wait"; link: LinkStart; exp: number } | { s: "pin"; token: string; hasPin: boolean; pinLen: number; name: string; lockedUntil: string | null };

export function Login({ onUpgrade }: { onUpgrade: () => void }) {
  const L = useL(); const lang = useLang(); const theme = useTheme();
  const [step, setStep] = useState<Step>({ s: "start" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState(""); const [pin2, setPin2] = useState("");
  const [, tick] = useState(0);
  useEffect(() => { document.title = L("Кіру · Medeo Басқару", "Вход · Medeo Управление"); }, [L]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);

  const begin = async () => {
    setBusy(true); setErr(null);
    try { const l = await linkStart(); setStep({ s: "wait", link: l, exp: Date.now() + l.expiresIn * 1000 }); window.open(l.url, "_blank", "noopener"); }
    catch (e) { setErr(errText(errCode(e))); } finally { setBusy(false); }
  };
  // Бот растағанша 3 с сайын сұраймыз
  const cur = useRef<string | null>(null);
  useEffect(() => {
    if (step.s !== "wait") { cur.current = null; return; }
    const t = step.link.token; cur.current = t;
    let stop = false;
    void (async () => {
      while (!stop && cur.current === t) {
        await new Promise((r) => setTimeout(r, 3000));
        if (stop) return;
        try {
          const r = await linkCheck(t);
          if (r.status === "pending") continue;
          if (r.status === "expired") { setErr(errText("expired")); setStep({ s: "start" }); return; }
          if (r.status === "ready") { setPin(""); setPin2(""); setStep({ s: "pin", token: t, ...r }); return; }
        } catch (e) { setErr(errText(errCode(e))); setStep({ s: "start" }); return; }
      }
    })();
    return () => { stop = true; };
  }, [step]);

  const submit = async () => {
    if (step.s !== "pin") return;
    const setup = !step.hasPin;
    if (setup && pin !== pin2) { setErr(L("PIN сәйкес емес.", "PIN не совпадает.")); return; }
    setBusy(true); setErr(null);
    try {
      const r = await linkCheck(step.token, pin, setup);
      if (r.status === "in") { signIn(r.token, r.name || step.name); if (r.upgrade) onUpgrade(); return; }
      if (r.status === "expired") { setErr(errText("expired")); setStep({ s: "start" }); return; }
    } catch (e) {
      const c = errCode(e); const b = errBody(e);
      if (c === "locked") setStep({ ...step, lockedUntil: b.until ?? new Date(Date.now() + 15 * 60_000).toISOString() });
      setErr(c === "bad_pin" && b.left != null ? `${errText(c)} ${L("Қалған әрекет", "Осталось попыток")}: ${b.left}` : errText(c));
      setPin(""); setPin2("");
    } finally { setBusy(false); }
  };

  const pinInput = (v: string, set: (v: string) => void, label: string, auto?: boolean, max = 6) => (
    <label className="field"><span>{label}</span>
      <div className={`input ${err ? "err" : ""}`}><input autoFocus={auto} type="password" inputMode="numeric" autoComplete="off" maxLength={max} value={v} style={{ fontFamily: "var(--mono)", fontSize: 22, letterSpacing: "0.6em" }}
        onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, max))} onKeyDown={(e) => e.key === "Enter" && void submit()} /></div></label>
  );
  const locked = step.s === "pin" && step.lockedUntil && new Date(step.lockedUntil).getTime() > Date.now();

  return (
    <div style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--bg-sidebar)" }}>
      <div className="row" style={{ padding: "16px 20px", justifyContent: "space-between" }}>
        <div className="row"><img className="brand-mark" src="/mark.svg" alt="" width={32} height={32} /><div className="col" style={{ gap: 0 }}><b>medeo</b><span className="t-label" style={{ fontSize: 10 }}>{L("Басқару", "Управление")}</span></div></div>
        <div className="row">
          <div className="seg"><button className={lang === "kk" ? "on" : ""} onClick={() => setLang("kk")}>ҚАЗ</button><button className={lang === "ru" ? "on" : ""} onClick={() => setLang("ru")}>РУС</button></div>
          <button className="iconbtn" onClick={toggleTheme} aria-label={L("Тақырып", "Тема")}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
        </div>
      </div>
      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: "24px 16px 64px" }}>
        <div className="card" style={{ width: "100%", maxWidth: 420, padding: 28, display: "flex", flexDirection: "column", gap: 18, borderRadius: 20 }}>
          {step.s === "start" && <>
            <div className="ib" style={{ width: 44, height: 44, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--purple-soft)", color: "var(--purple)" }}><Lock size={20} /></div>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{L("Medeo Басқару", "Medeo Управление")}</h1>
              <div className="c2">{L("Платформа иесіне арналған. Telegram арқылы растап, PIN-кодыңызды енгізіңіз.", "Для владельца платформы. Подтвердите через Telegram и введите PIN-код.")}</div>
            </div>
            {err && <div className="hint err" role="alert">{err}</div>}
            <button className="btn primary block" onClick={begin} disabled={busy}><Send size={16} />{L("Telegram арқылы кіру", "Войти через Telegram")}</button>
            <div className="t-cap c3">{L("Кіру тек рұқсат тізіміндегі аккаунтқа ашық. Әр кіру журналға жазылады.", "Вход открыт только аккаунтам из списка доступа. Каждый вход пишется в журнал.")}</div>
          </>}

          {step.s === "wait" && <>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{L("Telegram-да растаңыз", "Подтвердите в Telegram")}</h1>
              <div className="c2">{L("Бот ашылды. «Иә, кіремін» батырмасын басыңыз — осы бет өзі жалғасады.", "Бот открыт. Нажмите «Да, войти» — страница продолжит сама.")}</div>
            </div>
            <div className="banner blue"><div className="skel" style={{ width: 10, height: 10, borderRadius: 5, background: "var(--blue)" }} /><span className="t-s">{L("Растауды күтіп тұрмыз…", "Ждём подтверждения…")} {Math.max(0, Math.ceil((step.exp - Date.now()) / 1000))} {L("с", "с")}</span></div>
            <a className="btn secondary block" href={step.link.url} target="_blank" rel="noopener noreferrer"><Send size={16} />{L("Ботты қайта ашу", "Открыть бота снова")}</a>
            <button className="btn ghost block" onClick={() => setStep({ s: "start" })}>{L("Болдырмау", "Отмена")}</button>
          </>}

          {step.s === "pin" && <>
            <div className="ib" style={{ width: 44, height: 44, borderRadius: 12, display: "grid", placeItems: "center", background: "var(--green-soft)", color: "var(--green)" }}><ShieldCheck size={20} /></div>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{step.hasPin ? L(`Сәлем, ${step.name}`, `Здравствуйте, ${step.name}`) : L("PIN орнатыңыз", "Установите PIN")}</h1>
              <div className="c2">{step.hasPin ? L("Telegram расталды. PIN-кодыңызды енгізіңіз.", "Telegram подтверждён. Введите PIN-код.") : L("Алғаш кіріп тұрсыз. 6 таңбалы PIN ойлап табыңыз: ол кіруде және қауіпті әрекеттерде сұралады.", "Первый вход. Придумайте PIN из 6 цифр: он нужен для входа и опасных действий.")}</div>
            </div>
            {locked ? <div className="banner red t-s"><Lock size={16} />{L(`PIN құлыпталды. ${hm(step.lockedUntil!)} кейін көріңіз.`, `PIN заблокирован. Попробуйте после ${hm(step.lockedUntil!)}.`)}</div> : <>
              {pinInput(pin, setPin, step.hasPin ? L(`PIN · ${step.pinLen} таңба`, `PIN · ${step.pinLen} цифр`) : L("Жаңа PIN · 6 таңба", "Новый PIN · 6 цифр"), true, step.hasPin ? step.pinLen : 6)}
              {!step.hasPin && pinInput(pin2, setPin2, L("PIN-ді қайталаңыз", "Повторите PIN"))}
              {err && <div className="hint err" role="alert">{err}</div>}
              <button className="btn primary block" disabled={busy || pin.length !== (step.hasPin ? step.pinLen : 6) || (!step.hasPin && pin2.length !== 6)} onClick={submit}>{step.hasPin ? L("Кіру", "Войти") : L("PIN орнату және кіру", "Установить PIN и войти")}</button>
            </>}
            <div className="t-cap c3">{L("Растау 5 минут жарамды. 3 қате PIN — 15 минут құлып.", "Подтверждение действует 5 минут. 3 неверных PIN — блокировка на 15 минут.")}</div>
          </>}
        </div>
      </div>
    </div>
  );
}
