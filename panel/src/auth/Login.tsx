// Кіру (Figma 28 «Кіру»): телефон + 6 таңбалы код, не Telegram бот арқылы. Сессия — тек мекеме қызметкері үшін мәнді.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Send, Smartphone } from "lucide-react";
import { API_BASE, client, signIn, type Tokens, type User } from "../api";
import { errText, useLang, useL } from "../i18n";
import { TopBar } from "./Frame";

type Step = { s: "phone" } | { s: "code"; phone: string; masked: string; channel?: string; devCode?: string; resendAt: number } | { s: "tg"; token: string; url: string; exp: number };

async function call<T>(path: string, body: object): Promise<{ status: number; j: T & { ok?: boolean; error?: string } }> {
  const r = await fetch(API_BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

export function Login() {
  const L = useL(); const lang = useLang();
  // Қайда бара жатыр: шақыру сілтемесімен (/join/<код>) не мекеме өтінімімен (/apply) келсе — кірген соң сол бет ашылады
  const [goal] = useState(() => (location.pathname.startsWith("/join") ? "join" : location.pathname.startsWith("/apply") ? "apply" : "work"));
  // Телефон коды серверде өшірулі болса (SMS провайдері жоқ) — жұмыс істемейтін өрісті көрсетпейміз
  const [phoneOn, setPhoneOn] = useState(true);
  useEffect(() => { fetch(API_BASE + "/v1/app/config").then((r) => r.json()).then((j: { auth?: { phone?: boolean } }) => setPhoneOn(j.auth?.phone !== false)).catch(() => null); }, []);
  const [step, setStep] = useState<Step>({ s: "phone" });
  const [phone, setPhone] = useState("+7 ");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { document.title = L("Кіру · Medeo Бизнес", "Вход · Medeo Бизнес"); }, [L]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);

  const start = async (channel?: "sms" | "telegram" | "whatsapp") => {
    setBusy(true); setErr(null);
    try {
      const { j } = await call<{ phone: string; channel?: string; resendIn: number; devCode?: string; retryIn?: number }>("/v1/auth/phone/start", { phone, lang, ...(channel ? { channel } : {}) });
      if (!j.ok) { setErr(errText(j.error ?? "error")); return; }
      setStep({ s: "code", phone, masked: j.phone, channel: j.channel, devCode: j.devCode, resendAt: Date.now() + (j.resendIn ?? 60) * 1000 }); setCode("");
    } catch { setErr(errText("network")); } finally { setBusy(false); }
  };
  const verify = async (c: string) => {
    if (step.s !== "code") return;
    setBusy(true); setErr(null);
    try {
      const { j } = await call<{ user: User; session: Tokens; left?: number }>("/v1/auth/phone/verify", { phone: step.phone, code: c, client });
      if (!j.ok) { setErr(errText(j.error ?? "error") + (j.left ? ` ${L("Қалған әрекет", "Осталось попыток")}: ${j.left}` : "")); setCode(""); return; }
      signIn(j.session, j.user);
    } catch { setErr(errText("network")); } finally { setBusy(false); }
  };
  const tg = async () => {
    setBusy(true); setErr(null);
    try {
      const { j } = await call<{ token: string; url: string; expiresIn: number }>("/v1/auth/telegram/link", {});
      if (!j.ok) { setErr(errText(j.error ?? "error")); return; }
      setStep({ s: "tg", token: j.token, url: j.url, exp: Date.now() + j.expiresIn * 1000 });
      window.open(j.url, "_blank", "noopener");
    } catch { setErr(errText("network")); } finally { setBusy(false); }
  };
  // Telegram: бот растағанша 2 с сайын сұраймыз
  const tokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (step.s !== "tg") { tokenRef.current = null; return; }
    tokenRef.current = step.token;
    let stop = false;
    const loop = async () => {
      while (!stop && tokenRef.current === step.token) {
        await new Promise((r) => setTimeout(r, 2000));
        if (stop) return;
        try {
          const { status, j } = await call<{ user: User; session: Tokens }>("/v1/auth/telegram/link/poll", { token: step.token, client });
          if (status === 202) continue;
          if (status === 410) { setErr(L("Сілтеменің мерзімі өтті. Қайта басыңыз.", "Ссылка истекла. Нажмите ещё раз.")); setStep({ s: "phone" }); return; }
          if (j.ok && j.session) { signIn(j.session, j.user); return; }
        } catch { /* желі — қайталаймыз */ }
      }
    };
    void loop();
    return () => { stop = true; };
  }, [step, L]);

  const onPhone = (e: FormEvent) => { e.preventDefault(); void start(); };
  const digits = phone.replace(/\D/g, "");
  const left = step.s === "code" ? Math.max(0, Math.ceil((step.resendAt - Date.now()) / 1000)) : 0;

  return (
    <div style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--bg-sidebar)" }}>
      <TopBar exit={false} />
      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: "24px 16px 64px" }}>
        <div className="card" style={{ width: "100%", maxWidth: 420, padding: 28, display: "flex", flexDirection: "column", gap: 18, borderRadius: 20 }}>
          {step.s === "phone" && <>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{goal === "join" ? L("Командаға қосылу", "Присоединиться к команде") : goal === "apply" ? L("Мекемені тіркеу", "Регистрация заведения") : L("Мекеме панеліне кіру", "Вход в панель заведения")}</h1>
              <div className="c2">{goal === "join" ? L("Алдымен кіріңіз — содан кейін шақыру коды өзі ашылады.", "Сначала войдите — затем откроется код приглашения.") : goal === "apply" ? L("Алдымен кіріңіз — содан кейін өтінім ашылады. Жазғаныңыз сол аккаунтта сақталады.", "Сначала войдите — затем откроется заявка. Она сохранится в этом аккаунте.") : phoneOn ? L("Мекемеңізге тіркелген нөмірмен кіріңіз.", "Войдите по номеру, привязанному к заведению.") : L("Мекемеңізге тіркелген Telegram аккаунтымен кіріңіз.", "Войдите через аккаунт Telegram, привязанный к заведению.")}</div>
            </div>
            {phoneOn && <><form onSubmit={onPhone} className="col" style={{ gap: 12 }}>
              <label className="field"><span>{L("Телефон нөмірі", "Номер телефона")}</span>
                <div className={`input ${err ? "err" : ""}`}><Smartphone size={16} className="c3" /><input autoFocus inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 700 000 00 00" /></div></label>
              <button className="btn primary block" disabled={busy || digits.length < 11}>{L("Код алу", "Получить код")}</button>
            </form>
            <div className="row c3 t-cap" style={{ gap: 12 }}><div className="grow sep" />{L("немесе", "или")}<div className="grow sep" /></div></>}
            {err && <div className="hint err" role="alert">{err}</div>}
            <button className={`btn ${phoneOn ? "secondary" : "primary"} block`} onClick={tg} disabled={busy}><Send size={16} />{L("Telegram арқылы кіру", "Войти через Telegram")}</button>
            {goal === "work" && <div className="t-cap c3" style={{ textAlign: "center" }}>{L("Мекемеңіз әлі тіркелмеген бе?", "Заведение ещё не подключено?")} <a href="/apply">{L("Өтінім толтыру", "Заполнить заявку")}</a></div>}
          </>}

          {step.s === "code" && <>
            <button className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }} onClick={() => { setStep({ s: "phone" }); setErr(null); }}><ArrowLeft size={14} />{L("Артқа", "Назад")}</button>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{L("Кодты енгізіңіз", "Введите код")}</h1>
              <div className="c2">{step.channel === "telegram" ? L(`Кодты Telegram-ға жібердік: ${step.masked}`, `Код отправлен в Telegram: ${step.masked}`) : step.channel === "whatsapp" ? L(`Кодты WhatsApp-қа жібердік: ${step.masked}`, `Код отправлен в WhatsApp: ${step.masked}`) : L(`SMS-пен жібердік: ${step.masked}`, `Отправили SMS: ${step.masked}`)}</div>
            </div>
            <label className="field"><span>{L("6 таңбалы код", "Код из 6 цифр")}</span>
              <div className={`input ${err ? "err" : ""}`}><input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} style={{ fontFamily: "var(--mono)", fontSize: 20, letterSpacing: "0.4em" }}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); if (v.length === 6) void verify(v); }} /></div></label>
            {step.devCode && <div className="hint">{L("Сынақ ортасы, код:", "Тестовая среда, код:")} <b className="t-mono">{step.devCode}</b></div>}
            {err && <div className="hint err" role="alert">{err}</div>}
            <button className="btn primary block" disabled={busy || code.length !== 6} onClick={() => verify(code)}>{L("Кіру", "Войти")}</button>
            <div className="row wrap t-s" style={{ justifyContent: "center", gap: 6 }}>
              {left > 0 ? <span className="c3">{L(`Қайта жіберу: ${left} с`, `Отправить снова через ${left} с`)}</span> : <>
                <button className="btn ghost s" onClick={() => start()} disabled={busy}>{L("Қайта жіберу", "Отправить снова")}</button>
                {step.channel !== "sms" && <button className="btn ghost s" onClick={() => start("sms")} disabled={busy}>{L("SMS-пен алу", "Получить по SMS")}</button>}
              </>}
            </div>
          </>}

          {step.s === "tg" && <>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{L("Telegram-да растаңыз", "Подтвердите в Telegram")}</h1>
              <div className="c2">{L("Бот ашылды. «Иә, кіремін» батырмасын басыңыз — осы бет өзі жаңарады.", "Бот открыт. Нажмите «Да, войти» — эта страница обновится сама.")}</div>
            </div>
            <div className="banner blue"><div className="skel" style={{ width: 10, height: 10, borderRadius: 5, background: "var(--blue)" }} /><span className="t-s">{L("Растауды күтіп тұрмыз…", "Ждём подтверждения…")} {Math.max(0, Math.ceil((step.exp - Date.now()) / 1000))} {L("с", "с")}</span></div>
            <a className="btn secondary block" href={step.url} target="_blank" rel="noopener noreferrer"><Send size={16} />{L("Ботты қайта ашу", "Открыть бота снова")}</a>
            <button className="btn ghost block" onClick={() => setStep({ s: "phone" })}>{L("Телефонмен кіру", "Войти по телефону")}</button>
            {err && <div className="hint err">{err}</div>}
          </>}
        </div>
      </div>
    </div>
  );
}
