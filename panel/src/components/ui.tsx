// Ортақ бөлшектер: карточка, чип, сегмент, ауыстырғыш, терезе, тост, күйлер (бос, қате, жүктелу).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, Inbox, Lock, RefreshCw, X } from "lucide-react";
import { ApiError, errCode } from "../lib/api";
import { errText, useL } from "../lib/i18n";
import { initials } from "../lib/venue";

export function Card({ title, extra, children, pad = true, className }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; pad?: boolean; className?: string }) {
  return (
    <section className={`card ${className ?? ""}`}>
      {(title || extra) && <div className="card-h"><div className="grow t-card">{title}</div>{extra}</div>}
      {pad ? <div className="card-b">{children}</div> : children}
    </section>
  );
}
export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${title} · Medeo Бизнес`; }, [title]);
  return <div className="phead"><div className="ttl"><h1 className="t-page">{title}</h1>{sub && <div className="c2">{sub}</div>}</div>{children && <div className="row wrap">{children}</div>}</div>;
}
export const Chip = ({ tone, dot, children }: { tone?: "green" | "red" | "amber" | "blue" | "purple"; dot?: boolean; children: ReactNode }) => <span className={`chip ${tone ?? ""}`}>{dot && <i />}{children}</span>;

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
  if (error instanceof ApiError && error.status === 403) return <div className="state"><div className="ib" style={{ background: "var(--amber-soft)", color: "var(--amber)" }}><Lock size={20} /></div><div className="t-card">{L("Бұл бөлімге рұқсат жоқ", "Нет доступа к этому разделу")}</div><div className="c2 t-s">{L("Рұқсатты мекеме иесі береді.", "Доступ выдаёт владелец заведения.")}</div></div>;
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

/** Бот хабарламасындағы сілтеме (/orders?o=<id>, /complaints?c=<id>): сол жолға жылжытып, жиегін белгілейміз */
export function useFocus(param: string) {
  const [id] = useState(() => new URLSearchParams(location.search).get(param));
  const done = useRef(false);
  return (rowId: string, style: CSSProperties = {}) => (rowId !== id ? { style } : {
    style: { ...style, boxShadow: "inset 3px 0 0 var(--blue)", background: "var(--blue-soft)" }, "aria-current": true as const,
    ref: (el: HTMLElement | null) => { if (el && !done.current) { done.current = true; el.scrollIntoView({ block: "center" }); } },
  });
}
