// Мекеме панеліне кіру: тек Telegram бот арқылы растау (телефонмен кіру толық алынып тасталған).
import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { API_BASE, client, signIn, type Tokens, type User } from "../lib/api";
import { errText, useL } from "../lib/i18n";
import { TopBar } from "./Frame";

type Step = { s: "idle" } | { s: "tg"; token: string; url: string; exp: number };

async function call<T>(path: string, body: object): Promise<{ status: number; j: T & { ok?: boolean; error?: string } }> {
  const r = await fetch(API_BASE + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

export function Login() {
  const L = useL();
  // Қайда бара жатыр: шақыру сілтемесімен (/join/<код>) не мекеме өтінімімен (/apply) келсе — кірген соң сол бет ашылады
  const [goal] = useState(() => (location.pathname.startsWith("/join") ? "join" : location.pathname.startsWith("/apply") ? "apply" : "work"));
  const [step, setStep] = useState<Step>({ s: "idle" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { document.title = L("Кіру · Medeo Бизнес", "Вход · Medeo Бизнес"); }, [L]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);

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
      let delay = 2000;
      let fails = 0;
      while (!stop && tokenRef.current === step.token) {
        if (Date.now() > step.exp) {
          setErr(L("Сілтеменің мерзімі өтті. Қайта басыңыз.", "Ссылка истекла. Нажмите ещё раз."));
          setStep({ s: "idle" });
          return;
        }
        await new Promise((r) => setTimeout(r, delay));
        if (stop) return;
        if (Date.now() > step.exp) {
          setErr(L("Сілтеменің мерзімі өтті. Қайта басыңыз.", "Ссылка истекла. Нажмите ещё раз."));
          setStep({ s: "idle" });
          return;
        }
        try {
          const { status, j } = await call<{ user: User; session: Tokens }>("/v1/auth/telegram/link/poll", { token: step.token, client });
          if (status === 202) { fails = 0; delay = 2000; continue; }
          if (status === 410) { setErr(L("Сілтеменің мерзімі өтті. Қайта басыңыз.", "Ссылка истекла. Нажмите ещё раз.")); setStep({ s: "idle" }); return; }
          if (status === 429) { delay = Math.min(16_000, delay * 2); continue; }
          if (status === 401 || status === 403) { setErr(errText(j.error ?? "forbidden")); setStep({ s: "idle" }); return; }
          if (j.ok && j.session) { signIn(j.session, j.user); return; }
          fails++;
        } catch {
          fails++;
        }
        if (fails >= 5) {
          setErr(L("Сервермен байланыс үзілді. Қайта көріңіз.", "Связь с сервером прервалась. Попробуйте снова."));
          setStep({ s: "idle" });
          return;
        }
      }
    };
    void loop();
    return () => { stop = true; };
  }, [step, L]);

  return (
    <div style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--bg-sidebar)" }}>
      <TopBar exit={false} />
      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: "24px 16px 64px" }}>
        <div className="card" style={{ width: "100%", maxWidth: 420, padding: 28, display: "flex", flexDirection: "column", gap: 18, borderRadius: 20 }}>
          {step.s === "idle" && <>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{goal === "join" ? L("Командаға қосылу", "Присоединиться к команде") : goal === "apply" ? L("Мекемені тіркеу", "Регистрация заведения") : L("Мекеме панеліне кіру", "Вход в панель заведения")}</h1>
              <div className="c2">{goal === "join" ? L("Алдымен кіріңіз — содан кейін шақыру коды өзі ашылады.", "Сначала войдите — затем откроется код приглашения.") : goal === "apply" ? L("Алдымен кіріңіз — содан кейін өтінім ашылады. Жазғаныңыз сол аккаунтта сақталады.", "Сначала войдите — затем откроется заявка. Она сохранится в этом аккаунте.") : L("Мекемеңізге тіркелген Telegram аккаунтымен кіріңіз.", "Войдите через аккаунт Telegram, привязанный к заведению.")}</div>
            </div>
            {err && <div className="hint err" role="alert">{err}</div>}
            <button className="btn primary block" onClick={tg} disabled={busy}><Send size={16} />{L("Telegram арқылы кіру", "Войти через Telegram")}</button>
            {goal === "work" && <div className="t-cap c3" style={{ textAlign: "center" }}>{L("Мекемеңіз әлі тіркелмеген бе?", "Заведение ещё не подключено?")} <a href="/apply">{L("Өтінім толтыру", "Заполнить заявку")}</a></div>}
          </>}

          {step.s === "tg" && <>
            <div className="col" style={{ gap: 8 }}>
              <h1 className="t-page">{L("Telegram-да растаңыз", "Подтвердите в Telegram")}</h1>
              <div className="c2">{L("Бот ашылды. «Иә, кіремін» батырмасын басыңыз — осы бет өзі жаңарады.", "Бот открыт. Нажмите «Да, войти» — эта страница обновится сама.")}</div>
            </div>
            <div className="banner blue"><div className="skel" style={{ width: 10, height: 10, borderRadius: 5, background: "var(--blue)" }} /><span className="t-s">{L("Растауды күтіп тұрмыз…", "Ждём подтверждения…")} {Math.max(0, Math.ceil((step.exp - Date.now()) / 1000))} {L("с", "с")}</span></div>
            <a className="btn secondary block" href={step.url} target="_blank" rel="noopener noreferrer"><Send size={16} />{L("Ботты қайта ашу", "Открыть бота снова")}</a>
            <button className="btn ghost block" onClick={() => { setStep({ s: "idle" }); setErr(null); }}>{L("Болдырмау", "Отмена")}</button>
            {err && <div className="hint err">{err}</div>}
          </>}
        </div>
      </div>
    </div>
  );
}
