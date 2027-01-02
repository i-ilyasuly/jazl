// Қабық (Figma «Басқару»): «medeo БАСҚАРУ» логотипі, топтастырылған мәзір, сессия карточкасы (уақыт, PIN расталды), жоғарғы жолақ:
// жол · іздеу (мекеме, клиент, телефон) · «Жеке деректі жасыру» · PROD · қоңырау · тақырып. Мобильде — таб-бар және ашылмалы мәзір.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, ChevronRight, Eye, EyeOff, LogOut, Menu, Moon, Search, ShieldCheck, Sun, X } from "lucide-react";
import { adminName, API_BASE, expOf, signOut } from "../lib/api";
import { setLang, useLang, useL } from "../lib/i18n";
import { toggleTheme, useTheme } from "../lib/theme";
import { getPrivacy, onPrivacy, setPrivacy, useData, num } from "../lib/data";
import { Adm, type Attention } from "../lib/adm";
import { allItems, NAV, TABS, type Badge, type NavItem } from "./nav";

export const usePrivacy = () => useSyncExternalStore(onPrivacy, getPrivacy);
/** «Назар аударыңыздар» сандары: мәзір белгілері мен қоңырау (минут сайын жаңарады) */
export function useAttention() {
  const q = useData<Attention>("attention", Adm.attention);
  useEffect(() => { const t = setInterval(() => void q.reload(), 60_000); return () => clearInterval(t); }, [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  return q;
}
const prod = !/localhost|127\.0\.0\.1/.test(API_BASE);

export function Shell({ children }: { children: ReactNode }) {
  const L = useL(); const lang = useLang(); const theme = useTheme(); const privacy = usePrivacy();
  const loc = useLocation(); const nav = useNavigate();
  const att = useAttention().data;
  const venues = useData("venues:", () => Adm.venues(""));
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  useEffect(() => { setOpen(false); setBell(false); }, [loc.pathname]);
  const seg = loc.pathname.split("/")[1] ?? "";
  const items = allItems();
  const here = items.find((x) => x.path === seg);
  const badge = (b?: Badge) => {
    if (!b || !att) return b === "venues" ? venues.data?.venues.length ?? 0 : 0;
    return { venues: venues.data?.venues.length ?? 0, apps: att.apps, offers: att.offers_new + att.offers_changed, photos: att.photos, complaints: att.complaints, money: att.failed + att.refund_failed }[b];
  };

  const link = (x: NavItem) => {
    const n = badge(x.badge);
    return (
      <NavLink key={x.key} to={"/" + x.path} end={x.path === ""} className={({ isActive }) => `nav ${isActive ? "active" : ""}`} title={L(x.kk, x.ru)}>
        <x.icon size={18} strokeWidth={1.75} /><span>{L(x.kk, x.ru)}</span>
        {n > 0 && (x.dot ? <i className="dot" aria-label={String(n)} /> : <span className="count">{num(n)}</span>)}
      </NavLink>
    );
  };

  return (
    <div className="shell">
      {open && <div className="overlay show-m" style={{ zIndex: 44 }} onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "open" : ""}`} aria-label={L("Мәзір", "Меню")}>
        <div className="sb-venue">
          <img className="brand-mark" src="/mark.svg" alt="" width={32} height={32} />
          <div className="sb-text grow" style={{ minWidth: 0 }}><div className="t-strong">medeo</div><div className="t-label" style={{ fontSize: 10 }}>{L("Басқару", "Управление")}</div></div>
          {open && <button className="iconbtn show-m" onClick={() => setOpen(false)} aria-label="×"><X size={16} /></button>}
        </div>
        {NAV.map((g, i) => <div key={i} className="col" style={{ gap: 2 }}>{g.kk && <div className="sb-group t-label">{L(g.kk, g.ru!)}</div>}{g.items.map(link)}</div>)}
        <div style={{ flex: 1, minHeight: 16 }} />
        <SessionCard />
        <div className="sb-user">
          <div className="avatar av-purple">{(adminName() || "П")[0]}</div>
          <div className="sb-text grow" style={{ minWidth: 0 }}>
            <div className="t-s t-strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{adminName() || L("Патша", "Владелец")}</div>
            <div className="t-cap c3">{L("Иесі · барлық құқық", "Владелец · все права")}</div>
          </div>
          <button className="iconbtn" style={{ width: 30, height: 30 }} onClick={() => { signOut(); nav("/"); }} aria-label={L("Шығу", "Выйти")} title={L("Шығу", "Выйти")}><LogOut size={14} /></button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="iconbtn show-m" onClick={() => setOpen(true)} aria-label={L("Мәзір", "Меню")}><Menu size={18} /></button>
          <div className="show-m t-strong grow" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{here ? L(here.kk, here.ru) : L("Басқару", "Управление")}</div>
          <nav className="crumbs grow" aria-label="breadcrumb"><span>{L("Басқару", "Управление")}</span>{here && <><ChevronRight size={14} /><b>{L(here.kk, here.ru)}</b></>}</nav>
          <SearchBox venues={venues.data?.venues ?? []} />
          <button className={`btn ghost s hide-m ${privacy ? "on" : ""}`} onClick={() => setPrivacy(!privacy)} aria-pressed={privacy} title={L("Жеке деректі жасыру", "Скрыть личные данные")}>
            {privacy ? <EyeOff size={15} /> : <Eye size={15} />}<span className="hide-t">{L("Жеке деректі жасыру", "Скрыть личные данные")}</span>
          </button>
          <span className={`chip ${prod ? "red" : "amber"}`} title={API_BASE}>{prod ? "PROD" : "DEV"}</span>
          <div style={{ position: "relative" }}>
            <button className="iconbtn" onClick={() => setBell((x) => !x)} aria-label={L("Хабарландырулар", "Уведомления")} aria-expanded={bell}><Bell size={16} />{att && (att.apps || att.complaints || att.failed || att.refund_failed || att.offers_new || att.photos) ? <i className="badge" /> : null}</button>
            {bell && <Bells att={att} onGo={(p) => nav(p)} />}
          </div>
          <button className="iconbtn" onClick={toggleTheme} aria-label={L("Тақырып", "Тема")}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
          <button className="btn ghost s hide-m" onClick={() => setLang(lang === "kk" ? "ru" : "kk")} aria-label={L("Тіл", "Язык")}>{lang === "kk" ? "ҚАЗ" : "РУС"}</button>
        </header>
        <main className="content" id="main" key={String(privacy)}>{children}</main>
      </div>

      <nav className="tabbar" aria-label={L("Негізгі бөлімдер", "Основные разделы")}>
        {TABS.map((k) => items.find((x) => x.key === k)!).map((x) => (
          <NavLink key={x.key} to={"/" + x.path} end={x.path === ""} className={({ isActive }) => (isActive ? "active" : "")}>
            <x.icon size={20} strokeWidth={1.75} />{L(x.kk, x.ru).split(" ")[0]}{badge(x.badge) > 0 && x.key !== "venues" && <span className="badge">{badge(x.badge)}</span>}
          </NavLink>
        ))}
        <a href="#menu" onClick={(e) => { e.preventDefault(); setOpen(true); }}><Menu size={20} strokeWidth={1.75} />{L("Мәзір", "Меню")}</a>
      </nav>
    </div>
  );
}

/** Сессия карточкасы: токеннің қалған уақыты; 10 минут қалғанда сарғаяды, біткенде — шығады */
function SessionCard() {
  const L = useL();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => { tick((x) => x + 1); if (!expOf()) signOut(); }, 15_000); return () => clearInterval(t); }, []);
  const left = Math.max(0, expOf() - Date.now() / 1000);
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60);
  const warn = left < 600;
  return (
    <div className="sb-session sb-text">
      <div className="row" style={{ gap: 6 }}><span className="t-label">{L("Сессия", "Сессия")}</span><span className={`t-mono ${warn ? "ca" : "c2"}`} style={{ marginLeft: "auto" }}>{h}:{String(m).padStart(2, "0")}</span></div>
      <div className="track"><i style={{ width: `${Math.min(100, (left / (4 * 3600)) * 100)}%`, background: warn ? "var(--amber)" : "var(--green)" }} /></div>
      <div className="row t-cap c3" style={{ gap: 6 }}><ShieldCheck size={13} className="cg" />{L("PIN расталды · 4 сағ", "PIN подтверждён · 4 ч")}</div>
    </div>
  );
}

function Bells({ att, onGo }: { att: Attention | null | undefined; onGo: (p: string) => void }) {
  const L = useL();
  const rows = att ? [
    { n: att.apps, kk: "өтінім тексеруде", ru: "заявок на проверке", to: "/applications" },
    { n: att.offers_new + att.offers_changed, kk: "ұсыныс модерацияда", ru: "предложений на модерации", to: "/offers" },
    { n: att.photos, kk: "сурет тексеруде", ru: "фото на проверке", to: "/photos" },
    { n: att.complaints, kk: "жаңа шағым", ru: "новых жалоб", to: "/complaints" },
    { n: att.failed, kk: "сәтсіз төлем (24 сағ)", ru: "неудачных оплат (24 ч)", to: "/money" },
    { n: att.refund_failed, kk: "сәтсіз қайтару", ru: "неудачных возвратов", to: "/money" },
    { n: att.app_errors, kk: "адамда қосымша қатесі", ru: "пользователей с ошибками", to: "/analytics" },
  ].filter((x) => x.n > 0) : [];
  return (
    <div className="menu" role="menu" style={{ right: 0, top: "calc(100% + 6px)", minWidth: 280 }}>
      {rows.length ? rows.map((r) => <button key={r.kk} role="menuitem" onClick={() => onGo(r.to)}><span><b>{r.n}</b> {L(r.kk, r.ru)}</span><ChevronRight size={14} className="c3" /></button>)
        : <div className="t-s c3" style={{ padding: 10 }}>{L("Бәрі тыныш. Жаңа хабар жоқ.", "Всё спокойно. Новых уведомлений нет.")}</div>}
    </div>
  );
}

/** Іздеу (⌘K): бөлімдер және мекемелер. Клиент/пакет/телефон — «Клиенттер» бетіне іздеу сұрауымен өтеді. */
function SearchBox({ venues }: { venues: { id: string; name: string; city: string }[] }) {
  const L = useL(); const nav = useNavigate();
  const [q, setQ] = useState(""); const [focus, setFocus] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  const found = useMemo(() => {
    const s = q.trim().toLowerCase(); if (!s) return [];
    const secs = allItems().filter((x) => x.kk.toLowerCase().includes(s) || x.ru.toLowerCase().includes(s)).map((x) => ({ k: "s" + x.key, label: L(x.kk, x.ru), sub: L("Бөлім", "Раздел"), to: "/" + x.path }));
    const vs = venues.filter((v) => v.name.toLowerCase().includes(s) || v.city?.toLowerCase().includes(s)).slice(0, 6).map((v) => ({ k: v.id, label: v.name, sub: v.city, to: "/venues/" + v.id }));
    return [...vs, ...secs, { k: "client", label: `«${q.trim()}»`, sub: L("Клиент, пакет, чек №", "Клиент, пакет, № чека"), to: "/clients?q=" + encodeURIComponent(q.trim()) }];
  }, [q, venues, L]);
  const go = (to: string) => { nav(to); setQ(""); ref.current?.blur(); };
  return (
    <div className="search" style={{ position: "relative" }}>
      <Search size={15} />
      <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) go(found[0].to); if (e.key === "Escape") { setQ(""); ref.current?.blur(); } }}
        placeholder={L("Іздеу: мекеме, клиент, чек №…", "Поиск: заведение, клиент, № чека…")} aria-label={L("Іздеу", "Поиск")} />
      <span className="kbd">⌘K</span>
      {focus && found.length > 0 && (
        <div className="menu" style={{ top: "calc(100% + 6px)", left: 0, right: 0 }}>
          {found.map((x) => <button key={x.k} onMouseDown={(e) => { e.preventDefault(); go(x.to); }}><span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.label}</span><span className="t-cap c3">{x.sub}</span></button>)}
        </div>
      )}
    </div>
  );
}
