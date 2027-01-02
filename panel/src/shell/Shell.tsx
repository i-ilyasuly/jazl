// Қабық (Figma 20–28): бүйір мәзір, жоғарғы жолақ (жол, іздеу, қоңырау, тақырып), мобильде таб-бар және ашылмалы мәзір.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Bell, ChevronRight, ChevronsUpDown, LogOut, Menu, Moon, Search, Sun, UserRound, X } from "lucide-react";
import { me, signOut } from "../lib/api";
import { setLang, useLang, useL } from "../lib/i18n";
import { toggleTheme, useTheme } from "../lib/theme";
import { useToast } from "../components/ui";
import { activeOf, pickVenue, roleName, useCurrent, useData, useStaffList, V, type InboxItem, type Pulse, type StaffOf } from "../lib/venue";
import { allItems, HELP, NAV, TABS, type NavItem } from "./nav";

export function usePulse(vid: string | undefined) {
  const L = useL();
  const toast = useToast();
  const since = useRef<{ vid: string | undefined; at: string | null }>({ vid, at: null });
  const curSince = since.current.vid === vid ? since.current.at : null;
  const q = useData<Pulse>(vid ? `pulse:${vid}` : null, () => V.pulse(vid!, curSince));
  useEffect(() => {
    since.current = { vid, at: null };
  }, [vid]);
  useEffect(() => {
    if (!q.data) return;
    const prevAt = since.current.vid === vid ? since.current.at : null;
    const fresh = q.data.newOrders ?? [];
    if (prevAt && fresh.length) {
      toast(fresh.length === 1
        ? L(`🛒 Жаңа тапсырыс №${fresh[0].no}: ${fresh[0].title.split(" · ")[0]}`, `🛒 Новый заказ №${fresh[0].no}: ${fresh[0].title.split(" · ")[0]}`)
        : L(`🛒 Жаңа тапсырыстар: ${fresh.length}`, `🛒 Новых заказов: ${fresh.length}`));
    }
    since.current = { vid, at: q.data.now };
  }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!vid) return; const t = setInterval(() => void q.reload(), 30_000); return () => clearInterval(t); }, [vid, q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  return q.data?.counts;
}

const routeForStart = (start: string | null): string => {
  if (!start) return "/";
  if (start.startsWith("vo_")) return "/orders";
  if (start.startsWith("vc_")) return "/complaints";
  if (start === "v_reviews") return "/reviews";
  if (start === "v_team") return "/staff";
  if (start === "v_iiko") return "/iiko";
  if (start === "v_offers") return "/offers";
  if (start === "v_report") return "/reports";
  return "/";
};

export function Shell({ children }: { children: ReactNode }) {
  const L = useL(); const lang = useLang(); const theme = useTheme();
  const cur = useCurrent()!;
  const list = useStaffList();
  const loc = useLocation(); const nav = useNavigate();
  const counts = usePulse(cur.venue.id);
  const inboxQ = useData<{ unread: number; items: InboxItem[] }>(`inbox:${cur.venue.id}`, () => V.inbox(cur.venue.id));
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);
  useEffect(() => { setOpen(false); setMenu(false); setBell(false); }, [loc.pathname]);
  useEffect(() => { if (bell) void inboxQ.reload(); }, [bell]); // eslint-disable-line react-hooks/exhaustive-deps

  const can = (x: NavItem) => x.roles.includes(cur.role);
  const items = allItems().filter(can);
  const seg = loc.pathname.split("/")[1] ?? "";
  const here = items.find((x) => x.path === seg);
  const badge = (x: NavItem) => (x.badge === "orders" ? counts?.ordersOpen : x.badge === "reviews" ? counts?.reviewsUnanswered : x.badge === "complaints" ? counts?.complaintsNew : 0) ?? 0;
  const user = me();
  const name = (user ? [user.firstName, user.lastName].filter(Boolean).join(" ") : "") || user?.phone || "";
  const many = activeOf(list).length > 1;

  const link = (x: NavItem) => (
    <NavLink key={x.key} to={"/" + x.path} end={x.path === ""} className={({ isActive }) => `nav ${isActive ? "active" : ""}`} title={L(x.kk, x.ru)}>
      <x.icon size={18} strokeWidth={1.75} /><span>{L(x.kk, x.ru)}</span>
      {badge(x) > 0 && (x.badge === "complaints" ? <i className="dot" aria-label={String(badge(x))} /> : <span className="count">{badge(x)}</span>)}
    </NavLink>
  );

  const hasBadge = Boolean(counts?.ordersOpen || counts?.complaintsNew || counts?.reviewsUnanswered || (inboxQ.data?.unread ?? 0) > 0);

  return (
    <div className="shell">
      {open && <div className="overlay show-m" style={{ zIndex: 44 }} onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? "open" : ""}`} aria-label={L("Мәзір", "Меню")}>
        <div className="sb-venue">
          <div className="sb-logo">{cur.venue.logoUrl ? <img src={cur.venue.logoUrl} alt="" /> : cur.venue.name[0]}</div>
          <div className="sb-text grow" style={{ minWidth: 0 }}>
            <div className="t-strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cur.venue.name}</div>
            <div className="t-cap c3">{cur.venue.city} · {cur.venue.branchesTotal} {L("филиал", "филиал.")}</div>
          </div>
          {many && <button className="iconbtn sb-text" style={{ width: 28, height: 28 }} onClick={() => { pickVenue(null); nav("/"); }} aria-label={L("Мекемені ауыстыру", "Сменить заведение")}><ChevronsUpDown size={14} /></button>}
          {open && <button className="iconbtn show-m" onClick={() => setOpen(false)} aria-label="×"><X size={16} /></button>}
        </div>
        {NAV.map((g, i) => {
          const vis = g.items.filter(can);
          if (!vis.length) return null;
          return <div key={i} className="col" style={{ gap: 2 }}>{g.kk && <div className="sb-group t-label">{L(g.kk, g.ru!)}</div>}{vis.map(link)}</div>;
        })}
        <div style={{ flex: 1 }} />
        {link(HELP)}
        <div className="sb-user" style={{ position: "relative" }}>
          <button className="row grow" style={{ border: 0, background: "none", padding: 0, textAlign: "left", minWidth: 0 }} onClick={() => setMenu((x) => !x)} aria-haspopup="menu" aria-expanded={menu}>
            <div className="avatar av-blue">{user?.photoUrl ? <img src={user.photoUrl} alt="" /> : (user?.firstName?.[0] ?? <UserRound size={16} />)}</div>
            <div className="sb-text grow" style={{ minWidth: 0 }}><div className="t-s t-strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{name || "—"}</div><div className="t-cap c3">{roleName(cur.role)}</div></div>
          </button>
          {menu && (
            <div className="menu" role="menu" style={{ bottom: "calc(100% + 6px)", left: 0 }}>
              <button role="menuitem" onClick={() => setLang(lang === "kk" ? "ru" : "kk")}>{L("Тіл", "Язык")}<span className="c3">{lang === "kk" ? "Қазақша" : "Русский"}</span></button>
              <button role="menuitem" onClick={toggleTheme}>{L("Тақырып", "Тема")}<span className="c3">{theme === "dark" ? L("Түн", "Ночь") : L("Күндіз", "День")}</span></button>
              {many && <button role="menuitem" onClick={() => { pickVenue(null); nav("/"); }}>{L("Басқа мекеме", "Другое заведение")}<ChevronsUpDown size={14} /></button>}
              <button role="menuitem" className="cr" onClick={() => { signOut(); nav("/"); }}>{L("Шығу", "Выйти")}<LogOut size={14} /></button>
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="iconbtn show-m" onClick={() => setOpen(true)} aria-label={L("Мәзір", "Меню")}><Menu size={18} /></button>
          <div className="show-m t-strong grow" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{here ? L(here.kk, here.ru) : cur.venue.name}</div>
          <nav className="crumbs grow" aria-label="breadcrumb"><span>{cur.venue.name}</span>{here && <><ChevronRight size={14} /><b>{L(here.kk, here.ru)}</b></>}</nav>
          <SearchBox items={items} />
          <div style={{ position: "relative" }}>
            <button className="iconbtn" onClick={() => setBell((x) => !x)} aria-label={L("Хабарландырулар", "Уведомления")} aria-expanded={bell}><Bell size={16} />{hasBadge ? <i className="badge" /> : null}</button>
            {bell && <Bells counts={counts} cur={cur} inbox={inboxQ.data?.items ?? []} unread={inboxQ.data?.unread ?? 0} onReadAll={() => void V.readInbox(cur.venue.id).then(() => inboxQ.reload())} onGo={(p, id) => { if (id) void V.readInbox(cur.venue.id, id).then(() => inboxQ.reload()); setBell(false); nav(p); }} />}
          </div>
          <button className="iconbtn" onClick={toggleTheme} aria-label={L("Тақырып", "Тема")}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
        </header>
        <main className="content" id="main">{children}</main>
      </div>

      <nav className="tabbar" aria-label={L("Негізгі бөлімдер", "Основные разделы")}>
        {TABS.map((k) => items.find((x) => x.key === k)).filter((x): x is NavItem => !!x).map((x) => (
          <NavLink key={x.key} to={"/" + x.path} end={x.path === ""} className={({ isActive }) => (isActive ? "active" : "")}>
            <x.icon size={20} strokeWidth={1.75} />{L(x.kk, x.ru).split(" ")[0]}{badge(x) > 0 && <span className="badge">{badge(x)}</span>}
          </NavLink>
        ))}
        <a href="#menu" onClick={(e) => { e.preventDefault(); setOpen(true); }}><Menu size={20} strokeWidth={1.75} />{L("Мәзір", "Меню")}</a>
      </nav>
    </div>
  );
}

function Bells({ counts, cur, inbox, unread, onReadAll, onGo }: { counts: Pulse["counts"] | undefined; cur: StaffOf; inbox: InboxItem[]; unread: number; onReadAll: () => void; onGo: (p: string, id?: string) => void }) {
  const L = useL();
  const rows = [
    { n: counts?.ordersOpen ?? 0, kk: "ашық тапсырыс", ru: "открытых заказов", to: "/orders" },
    ...(cur.role !== "cashier" ? [
      { n: counts?.complaintsNew ?? 0, kk: "жаңа шағым", ru: "новых жалоб", to: "/complaints" },
      { n: counts?.reviewsUnanswered ?? 0, kk: "жауапсыз пікір", ru: "отзывов без ответа", to: "/reviews" },
    ] : []),
  ].filter((x) => x.n > 0);
  return (
    <div className="menu" role="menu" style={{ right: 0, top: "calc(100% + 6px)", minWidth: 300, maxHeight: 420, overflowY: "auto" }}>
      {rows.map((r) => <button key={r.to} role="menuitem" onClick={() => onGo(r.to)}><span><b>{r.n}</b> {L(r.kk, r.ru)}</span><ChevronRight size={14} className="c3" /></button>)}
      {inbox.length > 0 && (
        <>
          <div className="row" style={{ padding: "8px 10px 4px", borderTop: rows.length ? "1px solid var(--border)" : undefined }}>
            <span className="t-cap c3 grow">{L("Хабарламалар", "Сообщения")}</span>
            {unread > 0 && <button className="t-cap" style={{ border: 0, background: "none", color: "var(--accent)", cursor: "pointer", padding: 0 }} onClick={onReadAll}>{L("Бәрін оқылды", "Прочитать все")}</button>}
          </div>
          {inbox.slice(0, 12).map((x) => (
            <button key={x.id} role="menuitem" onClick={() => onGo(routeForStart(x.start), x.read ? undefined : x.id)} style={{ alignItems: "flex-start", gap: 8 }}>
              <span className="grow t-s" style={{ textAlign: "left", whiteSpace: "normal", fontWeight: x.read ? 400 : 600 }}>{L(x.kk, x.ru)}</span>
              {!x.read && <i className="dot" style={{ marginTop: 6 }} />}
            </button>
          ))}
        </>
      )}
      {!rows.length && !inbox.length && <div className="t-s c3" style={{ padding: "10px" }}>{L("Жаңа хабар жоқ", "Новых уведомлений нет")}</div>}
    </div>
  );
}

/** Іздеу: бөлімдер бойынша (⌘K / Ctrl+K) */
function SearchBox({ items }: { items: NavItem[] }) {
  const L = useL(); const nav = useNavigate();
  const [q, setQ] = useState(""); const [focus, setFocus] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  const found = useMemo(() => { const s = q.trim().toLowerCase(); return s ? items.filter((x) => x.kk.toLowerCase().includes(s) || x.ru.toLowerCase().includes(s)) : []; }, [q, items]);
  const go = (x: NavItem) => { nav("/" + x.path); setQ(""); ref.current?.blur(); };
  return (
    <div className="search" style={{ position: "relative" }}>
      <Search size={15} />
      <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) go(found[0]); if (e.key === "Escape") { setQ(""); ref.current?.blur(); } }}
        placeholder={L("Бөлімді іздеу…", "Поиск раздела…")} aria-label={L("Іздеу", "Поиск")} />
      <span className="kbd">⌘K</span>
      {focus && found.length > 0 && (
        <div className="menu" style={{ top: "calc(100% + 6px)", left: 0, right: 0 }}>
          {found.map((x) => <button key={x.key} onMouseDown={(e) => { e.preventDefault(); go(x); }}><span className="row"><x.icon size={15} />{L(x.kk, x.ru)}</span></button>)}
        </div>
      )}
    </div>
  );
}
