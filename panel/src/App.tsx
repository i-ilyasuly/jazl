// Қақпа: кірмеген → Кіру; мекеме жоқ / күтуде → түсіндірме; бірнеше мекеме → таңдау; әйтпесе — панель.
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ChevronRight, Clock, LogOut, Store, Wrench, WifiOff } from "lucide-react";
import { errCode, me, onAuth, onSys, session, signOut, sysState } from "./api";
import { errText, useL } from "./i18n";
import { Login } from "./auth/Login";
import { Shell } from "./shell/Shell";
import { ErrorState, PageSkeleton, ToastHost } from "./ui";
import { activeOf, clearCache, loadStaff, pickVenue, resetStaff, roleName, useCurrent, useStaffList } from "./venue";
import { Home } from "./pages/Home";

const Analytics = lazy(() => import("./pages/Analytics"));
const Offers = lazy(() => import("./pages/Offers"));
const OfferEdit = lazy(() => import("./pages/OfferEdit"));
const Orders = lazy(() => import("./pages/Orders"));
const History = lazy(() => import("./pages/History"));
const Reviews = lazy(() => import("./pages/Reviews"));
const Complaints = lazy(() => import("./pages/Complaints"));
const Money = lazy(() => import("./pages/Money"));
const Iiko = lazy(() => import("./pages/Iiko"));
const Reports = lazy(() => import("./pages/Reports"));
const Branches = lazy(() => import("./pages/Branches"));
const Staff = lazy(() => import("./pages/Staff"));
const Cashier = lazy(() => import("./pages/Cashier"));
const Settings = lazy(() => import("./pages/Settings"));
const Help = lazy(() => import("./pages/Help"));
const NotFound = lazy(() => import("./pages/NotFound"));

const useSession = () => useSyncExternalStore(onAuth, session);
const useSys = () => useSyncExternalStore(onSys, sysState);

export function App() {
  return <ToastHost><BrowserRouter><Gate /></BrowserRouter></ToastHost>;
}

function Gate() {
  const L = useL();
  const s = useSession();
  const sys = useSys();
  const list = useStaffList();
  const cur = useCurrent();
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    if (!s) { resetStaff(); clearCache(); return; }
    if (list === null) loadStaff().then(() => setErr(null), setErr);
  }, [s, list]);

  if (sys?.kind === "maintenance") return <Full icon={<Wrench size={22} />} tone="amber" title={L("Техникалық жұмыстар", "Технические работы")} text={sys.text || L("Жақында ораламыз. Сатылған пакеттер жарамды.", "Скоро вернёмся. Проданные пакеты действуют.")} action={<button className="btn secondary" onClick={() => location.reload()}>{L("Қайта тексеру", "Проверить снова")}</button>} />;
  if (!s) return <Login />;
  if (list === null) return err ? <Full title={L("Жүктелмеді", "Не загрузилось")} text={errText(errCode(err))} icon={<WifiOff size={22} />} tone="red" action={<button className="btn secondary" onClick={() => loadStaff().then(() => setErr(null), setErr)}>{L("Қайта көру", "Повторить")}</button>} /> : <div className="content" style={{ margin: "0 auto" }}><PageSkeleton /></div>;

  const act = activeOf(list);
  if (!act.length) {
    const pending = list.find((x) => x.status === "pending");
    return pending
      ? <Full icon={<Clock size={22} />} tone="amber" title={L("Рұқсат күтілуде", "Ожидает подтверждения")} text={L(`«${pending.venue.name}» иесі сізді растағаннан кейін панель ашылады.`, `Панель откроется, когда владелец «${pending.venue.name}» подтвердит вас.`)} action={<Out />} />
      : <Full icon={<Store size={22} />} tone="blue" title={L("Сіз әлі мекеме қызметкері емессіз", "Вы пока не сотрудник заведения")}
          text={L("Мекеме иесінен шақыру сілтемесін сұраңыз не Medeo ботындағы «Мекеме қосу» арқылы өтінім беріңіз.", "Попросите у владельца ссылку-приглашение или оставьте заявку в боте Medeo через «Подключить заведение».")} action={<Out />} />;
  }
  if (!cur) return <Picker />;
  return (
    <>
      {sys?.kind === "offline" && <div className="banner red" style={{ position: "fixed", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 60 }}><WifiOff size={16} /><span className="t-s">{L("Желі жоқ. Қосылғанда дерек өзі жаңарады.", "Нет сети. Данные обновятся при подключении.")}</span></div>}
      <Shell>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/analytics" element={<Only roles={["owner"]}><Analytics /></Only>} />
            <Route path="/offers" element={<Only roles={["owner", "manager"]}><Offers /></Only>} />
            <Route path="/offers/new" element={<Only roles={["owner", "manager"]}><OfferEdit /></Only>} />
            <Route path="/offers/:id" element={<Only roles={["owner", "manager"]}><OfferEdit /></Only>} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/history" element={<History />} />
            <Route path="/reviews" element={<Only roles={["owner", "manager"]}><Reviews /></Only>} />
            <Route path="/complaints" element={<Only roles={["owner", "manager"]}><Complaints /></Only>} />
            <Route path="/money" element={<Only roles={["owner"]}><Money /></Only>} />
            <Route path="/reports" element={<Only roles={["owner", "manager"]}><Reports /></Only>} />
            <Route path="/branches" element={<Only roles={["owner", "manager"]}><Branches /></Only>} />
            <Route path="/iiko" element={<Only roles={["owner"]}><Iiko /></Only>} />
            <Route path="/staff" element={<Only roles={["owner", "manager"]}><Staff /></Only>} />
            <Route path="/qr" element={<Cashier />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/help" element={<Help />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Shell>
    </>
  );
}

function Only({ roles, children }: { roles: ("owner" | "manager" | "cashier")[]; children: React.ReactNode }) {
  const cur = useCurrent();
  if (!cur || !roles.includes(cur.role)) return <div className="card"><ErrorState error={{ status: 403 }} /></div>;
  return <>{children}</>;
}

function Out() { const L = useL(); return <button className="btn secondary" onClick={() => signOut()}><LogOut size={16} />{L("Басқа нөмірмен кіру", "Войти с другим номером")}</button>; }

function Full({ icon, tone, title, text, action }: { icon: React.ReactNode; tone: "amber" | "red" | "blue"; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100%", display: "grid", placeItems: "center", padding: 16, background: "var(--bg-sidebar)" }}>
      <div className="card state" style={{ maxWidth: 440, width: "100%", borderRadius: 20 }}>
        <div className="ib" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>{icon}</div>
        <h1 className="t-section">{title}</h1><div className="c2">{text}</div>{action}
      </div>
    </div>
  );
}

/** Бірнеше мекеме (Figma 28 «Мекемені таңдау») */
function Picker() {
  const L = useL(); const list = activeOf(useStaffList()); const u = me();
  useEffect(() => { document.title = L("Мекемені таңдаңыз · Medeo Бизнес", "Выберите заведение · Medeo Бизнес"); }, [L]);
  return (
    <div style={{ minHeight: "100%", display: "grid", placeItems: "center", padding: 16, background: "var(--bg-sidebar)" }}>
      <div className="card" style={{ maxWidth: 480, width: "100%", borderRadius: 20, padding: 24 }}>
        <div className="col" style={{ gap: 6, marginBottom: 16 }}>
          <h1 className="t-page">{L("Мекемені таңдаңыз", "Выберите заведение")}</h1>
          <div className="c2">{u?.firstName ? L(`${u.firstName}, сіз бірнеше мекеменің қызметкерісіз.`, `${u.firstName}, вы сотрудник нескольких заведений.`) : ""}</div>
        </div>
        <div className="col" style={{ gap: 8 }}>
          {list.map((x) => (
            <button key={x.venue.id} className="row" onClick={() => pickVenue(x.venue.id)} style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 12, background: "var(--bg-surface)", textAlign: "left" }}>
              <div className="sb-logo">{x.venue.logoUrl ? <img src={x.venue.logoUrl} alt="" /> : x.venue.name[0]}</div>
              <div className="grow"><div className="t-strong">{x.venue.name}</div><div className="t-cap c3">{x.venue.city} · {roleName(x.role)}</div></div>
              <ChevronRight size={16} className="c3" />
            </button>
          ))}
        </div>
        <div style={{ marginTop: 16 }}><Out /></div>
      </div>
    </div>
  );
}
