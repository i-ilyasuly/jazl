import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Medeo Мекеме панелі (веб). Дизайн: Figma jrSOjGwvtYMSS8I3hwUjYX, беттер 20–28.
export default defineConfig({ plugins: [react()], server: { port: 5175 } });
