// Ортақ бөлшектер: карточка, чип, сегмент, ауыстырғыш, терезе, тост, күйлер (бос, қате, жүктелу).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Inbox, Lock, RefreshCw, ShieldCheck, X } from "lucide-react";
import { ApiError, errBody, errCode } from "./api";
import { errText, useL } from "./i18n";
import { initials } from "./data";

export function Card({ title, extra, children, pad = true, className }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; pad?: boolean; className?: string }) {
  return (
    <section className={`card ${className ?? ""}`}>
      {(title || extra) && <div className="card-h"><div className="grow t-card">{title}</div>{extra}</div>}
      {pad ? <div className="card-b">{children}</div> : children}
    </section>
  );
}
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · Medeo Басқару`; }, [title]);
  return <div className="phead"><div className="ttl"><h1 className="t-page">{title}</h1>{sub && <div className="c2">{sub}</div>}</div>{children && <div className="row wrap">{children}</div>}</div>;
}
export type Tone = "green" | "red" | "amber" | "blue" | "purple";
export const Chip = ({ tone, dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) => <span className={`chip ${tone ?? ""}`}>{dot && <i />}{children}</span>;

export function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return <div className="seg" role="tablist">{items.map(([k, label]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{label}</button>)}</div>;
}
export const Toggle = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) =>
  <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return <label className="field"><span>{label}</span><div className={`input ${error ? "err" : ""}`}>{children}</div>{error ? <div className="hint err">{error}</div> : hint ? <div className="hint">{hint}</div> : null}</label>;
}
export const Avatar = ({ name, url, tone }: { name: string; url?: string | null; tone?: "blue" | "green" | "orange" | "purple" }) =>
  <div className={`avatar ${tone ? "av-" + tone : ""}`}>{url ? <img src={url} alt="" /> : initials(name)}</div>;
const tones = ["blue", "green", "orange", "purple"] as const;
export const toneOf = (s: string) => tones[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % tones.length];

export function Stars({ n }: { n: number }) { return <span aria-label={`${n}/5`} style={{ color: "var(--amber)", letterSpacing: 1 }}>{"★".repeat(n)}<span style={{ color: "var(--chart-dim)" }}>{"★".repeat(5 - n)}</span></span>; }

export function Delta({ v, suffix = "%" }: { v: number | null; suffix?: string }) {
  if (v == null) return null;
  return <span className={`t-cap ${v >= 0 ? "cg" : "cr"}`}>{v >= 0 ? "↑" : "↓"} {Math.abs(v)}{suffix}</span>;
}

export function Bars({ values, height = 120, hiLast = true, labels }: { values: number[]; height?: number; hiLast?: boolean; labels?: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="bars" style={{ height }}>{values.map((v, i) => <i key={i} title={String(v)} className={hiLast && i === values.length - 1 ? "hi" : ""} style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />)}</div>
      {labels && <div className="row" style={{ gap: 4 }}>{labels.map((l, i) => <span key={i} className="t-cap c3" style={{ flex: 1, textAlign: "center" }}>{l}</span>)}</div>}
    </div>
  );
}

// ── Күйлер ──
export function Skeleton({ rows = 3, h = 18 }: { rows?: number; h?: number }) {
  return <div className="col" style={{ gap: 12, padding: 20 }} aria-busy="true">{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: h, width: `${90 - i * 12}%` }} />)}</div>;
}
export function PageSkeleton() {
  return (
    <div className="col" style={{ gap: 20 }} aria-busy="true">
      <div className="skel" style={{ height: 36, width: 260 }} />
      <div className="grid g4">{[0, 1, 2, 3].map((i) => <div key={i} className="card"><Skeleton rows={2} h={22} /></div>)}</div>
      <div className="card"><Skeleton rows={5} /></div>
    </div>
  );
}
export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return <div className="state"><div className="ib" style={{ background: "var(--bg-subtle)", color: "var(--text-3)" }}>{icon ?? <Inbox size={20} />}</div><div className="t-card">{title}</div>{text && <div className="c2 t-s" style={{ maxWidth: 380 }}>{text}</div>}{action}</div>;
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const L = useL();
  const code = errCode(error);
  if (error instanceof ApiError && error.status === 403) return <div className="state"><div className="ib" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><Lock size={20} /></div><div className="t-card">{L("Бұл бөлімге рұқсат жоқ", "Нет доступа к этому разделу")}</div><div className="c2 t-s">{L("Аккаунт рұқсат тізімінде емес.", "Аккаунта нет в списке доступа.")}</div></div>;
  return (
    <div className="state">
      <div className="ib" style={{ background: "var(--red-soft)", color: "var(--red)" }}><AlertTriangle size={20} /></div>
      <div className="t-card">{L("Жүктелмеді", "Не загрузилось")}</div>
      <div className="c2 t-s">{errText(code)}</div>
      {retry && <button className="btn secondary s" onClick={retry}><RefreshCw size={14} />{L("Қайта көру", "Повторить")}</button>}
    </div>
  );
}
/** Дерек күйіне қарай: жүктелу / қате / мазмұн */
export function Load<T>({ q, children, skeleton }: { q: { data: T | null; error: unknown; reload: () => void }; children: (d: T) => ReactNode; skeleton?: ReactNode }) {
  if (q.data) return <>{children(q.data)}</>;
  if (q.error) return <ErrorState error={q.error} retry={q.reload} />;
  return <>{skeleton ?? <Skeleton />}</>;
}

// ── Терезе ──
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 640 } : undefined}>
        <div className="row" style={{ padding: "18px 20px 8px" }}><h2 className="t-section grow">{title}</h2><button className="iconbtn" style={{ border: 0 }} onClick={onClose} aria-label="×"><X size={18} /></button></div>
        <div style={{ padding: "8px 20px 20px" }} className="col">{children}</div>
        {footer && <div className="row" style={{ padding: "12px 20px 20px", justifyContent: "flex-end" }}>{footer}</div>}
      </div>
    </div>
  );
}

// ── Тост ──
type T = { id: number; text: string; tone: "ok" | "err" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastHost({ children }: { children: ReactNode }) {
  const [list, setList] = useState<T[]>([]);
  const push = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className="toast"><i style={{ background: t.tone === "ok" ? "var(--green)" : "var(--red)" }} />{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}
/** Әрекет: батырма бос емес кезде қайта басылмайды, қатесі тостпен шығады */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <R,>(f: () => Promise<R>, ok?: string): Promise<R | undefined> => {
    setBusy(true);
    try { const r = await f(); if (ok) toast(ok); return r; }
    catch (e) { toast(errText(errCode(e)), "err"); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return { busy, run };
}

// ── Басқаруға тән бөлшектер ──
/** Шағын сызықтық график (KPI карточкалары) */
export function Spark({ values, tone = "blue", h = 32 }: { values: number[]; tone?: Tone; h?: number }) {
  if (values.length < 2) return <div style={{ height: h }} />;
  const max = Math.max(1, ...values), min = Math.min(0, ...values), w = 100;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`).join(" ");
  return <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }} aria-hidden><polyline points={pts} fill="none" stroke={`var(--${tone})`} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
/** Үлес жолағы: міндеттеме / шек, воронка қадамы */
export function Meter({ value, max, tone }: { value: number; max: number; tone?: Tone }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const t = tone ?? (p >= 90 ? "red" : p >= 70 ? "amber" : "blue");
  return <div className="track" title={`${Math.round(p)}%`}><i style={{ width: `${p}%`, background: `var(--${t})` }} /></div>;
}
export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return <div><span className="t-label">{label}</span><span className="t-num">{value}</span>{sub && <span className="t-cap c3">{sub}</span>}</div>;
}

/** Қауіпті әрекетті PIN-мен растау (Figma «Әрекетті растаңыз»): 6 таңба, қате болса — қалған әрекет, 3 қатеден соң 15 мин құлып */
export function PinConfirm({ title, text, danger, cta, children, onConfirm, onClose }: { title: string; text?: ReactNode; danger?: boolean; cta?: string; children?: ReactNode; onConfirm: (pin: string) => Promise<unknown>; onClose: () => void }) {
  const L = useL();
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const go = async () => {
    if (pin.length < 4 || busy) return;
    setBusy(true); setErr(null);
    try { await onConfirm(pin); }
    catch (e) {
      const c = errCode(e); const b = errBody(e);
      setErr(c === "bad_pin" && b.left != null ? `${errText(c)} ${L("Қалған әрекет", "Осталось попыток")}: ${b.left}` : errText(c));
      setPin(""); ref.current?.focus();
    } finally { setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className={`btn ${danger ? "danger" : "primary"}`} disabled={busy || pin.length < 4} onClick={go}>{cta ?? L("Растау", "Подтвердить")}</button></>}>
      {text && <div className="t-s c2">{text}</div>}
      {children}
      <label className="field"><span className="row" style={{ gap: 6 }}><ShieldCheck size={14} />{L("PIN-кодыңыз", "Ваш PIN-код")}</span>
        <div className={`input ${err ? "err" : ""}`}><input ref={ref} autoFocus type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} style={{ fontFamily: "var(--mono)", fontSize: 20, letterSpacing: "0.5em" }}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && void go()} aria-label="PIN" /></div>
        {err ? <div className="hint err" role="alert">{err}</div> : <div className="hint">{L("Әрекет журналға жазылады.", "Действие запишется в журнал.")}</div>}
      </label>
    </Modal>
  );
}
