// Шақыру кодымен командаға қосылу: /join немесе /join/<код> (иесі Қызметкерлер бетінде сілтеме жасайды). Бұрын бұл тек мини аппта болатын.
// Код дұрыс болса — өтініш иесіне барады, ол растағаннан кейін панель ашылады (App.tsx «Рұқсат күтілуде»).
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { errCode, me } from "../lib/api";
import { TopBar } from "../auth/Frame";
import { errText, useL } from "../lib/i18n";
import { loadStaff, V } from "../lib/venue";

export default function Join() {
  const L = useL(); const nav = useNavigate(); const u = me();
  const { code: pre = "" } = useParams();
  const [code, setCode] = useState(pre.replace(/\D/g, "").slice(0, 6));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = L("Командаға қосылу · Medeo Бизнес", "Присоединиться к команде · Medeo Бизнес"); }, [L]);
  const join = async () => {
    setBusy(true); setErr(null);
    try { await V.join(code); await loadStaff(); nav("/", { replace: true }); }
    catch (e) { setErr(errCode(e) === "bad_code" ? L("Код қате не мерзімі өткен. Иесінен жаңа сілтеме сұраңыз: ол 24 сағат жарамды.", "Код неверный или истёк. Попросите у владельца новую ссылку: она действует 24 часа.") : errText(errCode(e))); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ minHeight: "100%", display: "flex", flexDirection: "column", background: "var(--bg-sidebar)" }}>
      <TopBar />
      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: "24px 16px 64px" }}>
        <form className="card" onSubmit={(e) => { e.preventDefault(); if (code.length === 6 && !busy) void join(); }} style={{ width: "100%", maxWidth: 420, padding: 28, display: "flex", flexDirection: "column", gap: 18, borderRadius: 20 }}>
          <div className="col" style={{ gap: 8 }}>
            <h1 className="t-page">{L("Командаға қосылу", "Присоединиться к команде")}</h1>
            <div className="c2">{L(`${u?.firstName ? u.firstName + ", м" : "М"}екеме иесі жіберген 6 санды кодты енгізіңіз.`, `${u?.firstName ? u.firstName + ", в" : "В"}ведите 6-значный код от владельца заведения.`)}</div>
          </div>
          <label className="field"><span>{L("Шақыру коды", "Код приглашения")}</span>
            <div className={`input ${err ? "err" : ""}`}><input autoFocus inputMode="numeric" autoComplete="off" maxLength={7} value={code} placeholder="000000" style={{ fontFamily: "var(--mono)", fontSize: 20, letterSpacing: "0.4em" }}
              onChange={(e) => { setErr(null); setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); }} /></div></label>
          {err && <div className="hint err" role="alert">{err}</div>}
          <button className="btn primary block" disabled={busy || code.length !== 6}><UserPlus size={16} />{L("Қосылу", "Присоединиться")}</button>
          <button type="button" className="btn ghost block" onClick={() => nav("/", { replace: true })}>{L("Кейін", "Позже")}</button>
        </form>
      </div>
    </div>
  );
}
