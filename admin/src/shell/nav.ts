// Бүйір мәзір (Figma «Басқару»): Пульс · ЖЕЛІ · АДАМДАР · АҚША · ТАЛДАУ · ЖҮЙЕ
import { Activity, BarChart3, FileCheck2, Images, ScrollText, Settings, Store, Tag, Users, Wallet, MessageSquareWarning, type LucideIcon } from "lucide-react";

export type Badge = "venues" | "apps" | "offers" | "photos" | "complaints" | "money";
export interface NavItem { key: string; path: string; icon: LucideIcon; kk: string; ru: string; badge?: Badge; dot?: boolean }
export interface NavGroup { kk?: string; ru?: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { items: [{ key: "pulse", path: "", icon: Activity, kk: "Пульс", ru: "Пульс" }] },
  { kk: "Желі", ru: "Сеть", items: [
    { key: "venues", path: "venues", icon: Store, kk: "Мекемелер", ru: "Заведения", badge: "venues" },
    { key: "apps", path: "applications", icon: FileCheck2, kk: "Өтінімдер · KYC", ru: "Заявки · KYC", badge: "apps" },
    { key: "offers", path: "offers", icon: Tag, kk: "Ұсыныстар", ru: "Предложения", badge: "offers" },
    { key: "photos", path: "photos", icon: Images, kk: "Суреттер", ru: "Фото", badge: "photos" },
  ] },
  { kk: "Адамдар", ru: "Люди", items: [
    { key: "clients", path: "clients", icon: Users, kk: "Клиенттер", ru: "Клиенты" },
    { key: "complaints", path: "complaints", icon: MessageSquareWarning, kk: "Шағым және пікір", ru: "Жалобы и отзывы", badge: "complaints", dot: true },
  ] },
  { kk: "Ақша", ru: "Деньги", items: [{ key: "money", path: "money", icon: Wallet, kk: "Ақша", ru: "Деньги", badge: "money" }] },
  { kk: "Талдау", ru: "Аналитика", items: [{ key: "analytics", path: "analytics", icon: BarChart3, kk: "Терең талдау", ru: "Глубокий анализ" }] },
  { kk: "Жүйе", ru: "Система", items: [
    { key: "settings", path: "settings", icon: Settings, kk: "Баптаулар", ru: "Настройки" },
    { key: "log", path: "log", icon: ScrollText, kk: "Журнал", ru: "Журнал" },
  ] },
];
export const allItems = () => NAV.flatMap((g) => g.items);
/** Мобиль таб-бар */
export const TABS = ["pulse", "venues", "complaints", "money"];
