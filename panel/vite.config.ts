import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Medeo Мекеме панелі (веб). Дизайн: Figma jrSOjGwvtYMSS8I3hwUjYX, беттер 20–28.
export default defineConfig({
  plugins: [react()],
  worker: { format: "es" }, // MapLibre 6 воркері — ES модуль (src/map/PinPicker.tsx)
  // es2022: әдепкі ескі нысанға (es2020) айналдырғанда MapLibre 6.23 воркері үнсіз бұзылады («e is not defined») — карта бос шығады
  build: { target: "es2022" },
  server: { port: 5175 },
});
