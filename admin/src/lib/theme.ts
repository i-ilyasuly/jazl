// Күндіз / түн: таңдау браузерде сақталады; таңдалмаса — жүйе баптауы (index.html-дағы скрипт бірінші кадрда қояды).
import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";
const KEY = "medeo_admin_theme";
const subs = new Set<() => void>();
const cur = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
export function setTheme(t: Theme) { document.documentElement.dataset.theme = t; try { localStorage.setItem(KEY, t); } catch { /* */ } subs.forEach((f) => f()); }
export const toggleTheme = () => setTheme(cur() === "dark" ? "light" : "dark");
export const useTheme = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, cur);
