import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Medeo Басқару (веб). Дизайн: Figma jrSOjGwvtYMSS8I3hwUjYX, «Басқару» беттері (Пульс … Баптаулар және журнал).
export default defineConfig({ plugins: [react()], server: { port: 5176 } });
