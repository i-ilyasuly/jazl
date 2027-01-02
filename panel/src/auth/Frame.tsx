// Мекеме таңдалмай тұрғандағы беттердің қаңқасы: жоғарғы жолақ (логотип, тіл, тақырып, шығу) және ортадағы хабар картасы.
// Кіру, шақыру коды (Join), мекеме өтінімі (Apply) және күту күйлері осыны қолданады.
import type { ReactNode } from "react";
import { LogOut, Moon, Sun } from "lucide-react";
import { session, signOut } from "../lib/api";
import { setLang, useL, useLang } from "../lib/i18n";
import { toggleTheme, useTheme } from "../lib/theme";

export function TopBar({ exit = true }: { exit?: boolean }) {
  const L = useL(); const lang = useLang(); const theme = useTheme();
  return (
    <div className="row" style={{ padding: "16px 20px", justifyContent: "space-between" }}>
      <a href="/" className="row" style={{ color: "inherit", textDecoration: "none" }}><img className="brand-mark" src="/mark.svg" alt="" width={32} height={32} /><b>Medeo Бизнес</b></a>
      <div className="row">
        <div className="seg"><button className={lang === "kk" ? "on" : ""} onClick={() => setLang("kk")}>ҚАЗ</button><button className={lang === "ru" ? "on" : ""} onClick={() => setLang("ru")}>РУС</button></div>
        <button className="iconbtn" onClick={toggleTheme} aria-label={L("Тақырып", "Тема")}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
        {exit && session() && <button className="iconbtn" onClick={() => signOut()} aria-label={L("Шығу", "Выйти")} title={L("Шығу", "Выйти")}><LogOut size={16} /></button>}
      </div>
    </div>
  );
}

export function Out() { const L = useL(); return <button className="btn secondary" onClick={() => signOut()}><LogOut size={16} />{L("Басқа аккаунтпен кіру", "Войти с другим аккаунтом")}</button>; }

export function Full({ icon, tone, title, text, action }: { icon: ReactNode; tone: "amber" | "red" | "blue" | "green"; title: string; text: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ minHeight: "100%", display: "grid", placeItems: "center", padding: 16, background: "var(--bg-sidebar)" }}>
      <div className="card state" style={{ maxWidth: 440, width: "100%", borderRadius: 20 }}>
        <div className="ib" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>{icon}</div>
        <h1 className="t-section">{title}</h1><div className="c2">{text}</div>{action}
      </div>
    </div>
  );
}
