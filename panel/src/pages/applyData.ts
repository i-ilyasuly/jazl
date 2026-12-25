// Мекеме өтінімінің пішімі (backend/src/routes/apply.ts Data) және жіберу алдындағы тазалау
export type Kind = "food" | "coffee" | "hair";
export type Pos = "iiko" | "r_keeper" | "poster" | "syrve" | "paloma" | "other" | "none";
export interface Branch { address: string; open: string; close: string }
export interface Data {
  kind?: Kind; city?: string; name?: string; about?: string; link?: string; bin?: string; legalName?: string; director?: string; regDate?: string; authorized?: boolean;
  contactName?: string; phone?: string; email?: string; branches?: Branch[]; logoUrl?: string | null; coverUrl?: string | null; gallery?: string[];
  iban?: string; ownAccount?: boolean; agreeTerms?: boolean; agreePrivacy?: boolean; pos?: Pos; posOther?: string;
  opened?: string; rating2gis?: number; quietHours?: string; monthlyRevenue?: number; otherFinancing?: boolean;
}
export interface Doc { kind: string; fileName: string; size: number; mime: string }
export interface Application { id: string; status: "draft" | "review" | "need_info" | "rejected" | "approved"; data: Data; note: string | null; submittedAt: string | null; venueId?: string | null; docs: Doc[]; missing: string[] }
export type Part = "about" | "legal" | "contact" | "branches" | "photos" | "bank" | "docs" | "terms";

/** Серверге жіберілетін түрі: жарты жазылған филиал қосылмайды (сервер бүкіл сақтауды қайтарар еді) */
export const clean = (d: Data): Data => ({ ...d, ...(d.branches ? { branches: d.branches.map((b) => ({ ...b, address: b.address.trim() })).filter((b) => b.address.length >= 3) } : {}) });
/** Экранда босатылған сан өрістері: сервер ескі мәнін сақтап қалады, сондықтан өзіміз толмаған деп санаймыз */
export const localMissing = (d: Data): Part[] => (!d.opened || d.rating2gis == null || d.monthlyRevenue == null || d.branches?.some((b) => b.address.trim().length < 3) ? ["branches"] : []);
