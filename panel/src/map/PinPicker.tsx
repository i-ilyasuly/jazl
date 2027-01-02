// Филиалдың картадағы орны: картаны жылжытып, ортадағы түйреуішті кіреберіске қояды. Клиенттің картасында мекеме дәл осы жерде тұрады.
// Карта — MapLibre + OpenFreeMap (тегін, кілтсіз). Кітапхана тек осы терезе ашылғанда жүктеледі.
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { MapPin } from "lucide-react";
import { useL } from "../lib/i18n";
import { Modal } from "../components/ui";

const KARAGANDA: [number, number] = [73.095, 49.804];
export type LngLat = { lng: number; lat: number };

export default function PinPicker({ start, onPick, onClose }: { start: LngLat | null; onPick: (p: LngLat) => void; onClose: () => void }) {
  const L = useL();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [state, setState] = useState<"load" | "ok" | "err">("load");
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    let dead = false;
    void import("maplibre-gl").then((ml) => {
      if (dead || !box.current) return;
      ml.setWorkerUrl(workerUrl);
      const dark = document.documentElement.dataset.theme === "dark";
      const m = new ml.Map({ container: box.current, style: `https://tiles.openfreemap.org/styles/${dark ? "dark" : "liberty"}`, center: start ? [start.lng, start.lat] : KARAGANDA, zoom: start ? 17 : 12.5, attributionControl: { compact: true } });
      map.current = m;
      m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
      m.on("load", () => !dead && setState("ok"));
      m.on("error", () => !dead && setState((s) => (s === "load" ? "err" : s)));
      m.on("movestart", () => setMoving(true)); m.on("moveend", () => setMoving(false));
    }).catch(() => !dead && setState("err"));
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => { const c = map.current?.getCenter(); if (c) onPick({ lng: Number(c.lng.toFixed(6)), lat: Number(c.lat.toFixed(6)) }); };
  return (
    <Modal wide title={L("Картадағы орны", "Место на карте")} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={state !== "ok" || moving} onClick={done}>{L("Осы жер", "Это место")}</button></>}>
      <div className="t-s c2">{L("Картаны жылжытып, түйреуіштің ұшын кіреберіске қойыңыз.", "Двигайте карту, чтобы остриё булавки указало на вход.")}</div>
      <div style={{ position: "relative", height: 380, borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)", background: "var(--bg-subtle)" }}>
        <div ref={box} style={{ position: "absolute", inset: 0 }} data-testid="pin-map" />
        {state !== "ok" && <div className="c2 t-s" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 16, textAlign: "center" }}>{state === "err" ? L("Карта жүктелмеді. Интернетті тексеріп, терезені қайта ашыңыз.", "Карта не загрузилась. Проверьте интернет и откройте окно снова.") : L("Карта жүктелуде…", "Загружаем карту…")}</div>}
        {state === "ok" && <span aria-hidden style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%, ${moving ? "-112%" : "-100%"})`, transition: "transform .15s ease", color: "var(--blue)", pointerEvents: "none", filter: "drop-shadow(0 4px 6px rgba(0,0,0,.3))" }}><MapPin size={44} fill="var(--blue)" stroke="var(--bg-surface)" strokeWidth={1.6} /></span>}
      </div>
    </Modal>
  );
}
