// Бүйір мәзір (Figma 20 «Мекеме панелі»): топтар, белгішелер, кімге көрінеді (рөл — серверде де тексеріледі).
import { BarChart3, Plug, ClipboardList, FileText, HelpCircle, History, Home, MessageSquareWarning, QrCode, Settings, Star, Store, Tag, Users, Wallet, type LucideIcon } from "lucide-react";
import type { Role } from "../lib/venue";

export interface NavItem { key: string; path: string; icon: LucideIcon; kk: string; ru: string; roles: Role[]; badge?: "orders" | "reviews" | "complaints" }
export interface NavGroup { kk?: string; ru?: string; items: NavItem[] }
const ALL: Role[] = ["owner", "manager", "cashier"];
const OM: Role[] = ["owner", "manager"];
const O: Role[] = ["owner"];

export const NAV: NavGroup[] = [
  { items: [
    { key: "home", path: "", icon: Home, kk: "Басты бет", ru: "Главная", roles: ALL },
    { key: "analytics", path: "analytics", icon: BarChart3, kk: "Аналитика", ru: "Аналитика", roles: O },
  ] },
  { kk: "Сату", ru: "Продажи", items: [
    { key: "offers", path: "offers", icon: Tag, kk: "Ұсыныстар", ru: "Предложения", roles: OM },
    { key: "orders", path: "orders", icon: ClipboardList, kk: "Тапсырыстар", ru: "Заказы", roles: ALL, badge: "orders" },
    { key: "history", path: "history", icon: History, kk: "Қолдану тарихы", ru: "История использований", roles: ALL },
  ] },
  { kk: "Клиенттер", ru: "Клиенты", items: [
    { key: "reviews", path: "reviews", icon: Star, kk: "Пікірлер", ru: "Отзывы", roles: OM, badge: "reviews" },
    { key: "complaints", path: "complaints", icon: MessageSquareWarning, kk: "Шағымдар", ru: "Жалобы", roles: OM, badge: "complaints" },
  ] },
  { kk: "Қаржы", ru: "Финансы", items: [
    { key: "money", path: "money", icon: Wallet, kk: "Табыс және төлемдер", ru: "Доход и выплаты", roles: O },
    { key: "reports", path: "reports", icon: FileText, kk: "Есептер", ru: "Отчёты", roles: OM },
  ] },
  { kk: "Мекеме", ru: "Заведение", items: [
    { key: "branches", path: "branches", icon: Store, kk: "Филиалдар", ru: "Филиалы", roles: OM },
    { key: "staff", path: "staff", icon: Users, kk: "Қызметкерлер", ru: "Сотрудники", roles: OM },
    { key: "iiko", path: "iiko", icon: Plug, kk: "iiko касса", ru: "Касса iiko", roles: O },
    { key: "qr", path: "qr", icon: QrCode, kk: "Касса QR", ru: "QR кассы", roles: ALL },
    { key: "settings", path: "settings", icon: Settings, kk: "Баптаулар", ru: "Настройки", roles: ALL },
  ] },
];
export const HELP: NavItem = { key: "help", path: "help", icon: HelpCircle, kk: "Көмек", ru: "Помощь", roles: ALL };
export const allItems = () => [...NAV.flatMap((g) => g.items), HELP];
/** Мобиль таб-бары (Figma 28 «Мобиль»): 4 басты бөлім + «Мәзір» */
export const TABS = ["home", "orders", "qr", "history"];
