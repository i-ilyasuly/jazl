// Қақпа: сеанс жоқ → Кіру (бот + PIN); бар → Басқару қабығы. Ескі 4 таңбалы PIN болса — 6 таңбаға ауыстыру терезесі.
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { onAuth, onSys, session, signIn, sysState, errCode } from "./lib/api";
import { errText, useL } from "./lib/i18n";
import { Login } from "./auth/Login";
import { Shell } from "./shell/Shell";
import { Modal, PageSkeleton, ToastHost, useToast } from "./components/ui";
import { clearCache } from "./lib/data";
import { Adm } from "./lib/adm";
import Pulse from "./pages/Pulse";

const Venues = lazy(() => import("./pages/Venues"));
const VenuePage = lazy(() => import("./pages/VenuePage"));
const Applications = lazy(() => import("./pages/Applications"));
const ApplicationPage = lazy(() => import("./pages/ApplicationPage"));
const Offers = lazy(() => import("./pages/Offers"));
const Photos = lazy(() => import("./pages/Photos"));
const OfferPage = lazy(() => import("./pages/OfferPage"));
const Clients = lazy(() => import("./pages/Clients"));
const PackPage = lazy(() => import("./pages/PackPage"));
const Complaints = lazy(() => import("./pages/Complaints"));
const ComplaintPage = lazy(() => import("./pages/ComplaintPage"));
const Money = lazy(() => import("./pages/Money"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Settings = lazy(() => import("./pages/Settings"));
const Log = lazy(() => import("./pages/Log"));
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
  const [upgrade, setUpgrade] = useState(false);
  useEffect(() => { if (!s) clearCache(); }, [s]);
  if (!s) return <Login onUpgrade={() => setUpgrade(true)} />;
  return (
    <Shell>
      {sys?.kind === "offline" && <div className="banner red t-s">{L("Желі жоқ. Интернет қосылғанда дерек өзі жаңарады.", "Нет сети. Данные обновятся, когда появится интернет.")}</div>}
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<Pulse />} />
          <Route path="/venues" element={<Venues />} />
          <Route path="/venues/:id" element={<VenuePage />} />
          <Route path="/applications" element={<Applications />} />
          <Route path="/applications/:id" element={<ApplicationPage />} />
          <Route path="/offers" element={<Offers />} />
          <Route path="/photos" element={<Photos />} />
          <Route path="/offers/:id" element={<OfferPage />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/:id" element={<PackPage />} />
          <Route path="/complaints" element={<Complaints />} />
          <Route path="/complaints/:id" element={<ComplaintPage />} />
          <Route path="/money" element={<Money />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/log" element={<Log />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      {upgrade && <Upgrade onDone={() => setUpgrade(false)} />}
    </Shell>
  );
}

/** Аудит 2026-11-21: ескі 4 таңбалы PIN → 6 таңба */
function Upgrade({ onDone }: { onDone: () => void }) {
  const L = useL(); const toast = useToast();
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (a !== b) { setErr(L("PIN сәйкес емес.", "PIN не совпадает.")); return; }
    setBusy(true); setErr(null);
    try { const res = await Adm.pinChange(a); if (res.webToken) signIn(res.webToken); toast(L("PIN 6 таңбаға ауыстырылды", "PIN заменён на 6-значный")); onDone(); }
    catch (e) { setErr(errText(errCode(e))); } finally { setBusy(false); }
  };
  const inp = (v: string, set: (x: string) => void, label: string, auto?: boolean) => <label className="field"><span>{label}</span><div className="input"><input autoFocus={auto} type="password" inputMode="numeric" maxLength={6} value={v} onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 6))} style={{ fontFamily: "var(--mono)", fontSize: 20, letterSpacing: "0.5em" }} /></div></label>;
  return (
    <Modal title={L("PIN-ді 6 таңбаға ауыстырыңыз", "Смените PIN на 6-значный")} onClose={onDone} footer={<><button className="btn ghost" onClick={onDone}>{L("Кейін", "Позже")}</button><button className="btn primary" disabled={busy || a.length !== 6 || b.length !== 6} onClick={go}>{L("Сақтау", "Сохранить")}</button></>}>
      <div className="t-s c2">{L("Қауіпсіздік үшін PIN енді 6 таңбалы. Ескі 4 таңбалы PIN әзірге жұмыс істейді.", "Для безопасности PIN теперь из 6 цифр. Старый 4-значный пока работает.")}</div>
      {inp(a, setA, L("Жаңа PIN", "Новый PIN"), true)}{inp(b, setB, L("Қайталаңыз", "Повторите"))}
      {err && <div className="hint err">{err}</div>}
    </Modal>
  );
}
