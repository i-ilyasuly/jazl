// /v1/catalog жауабы (backend/src/routes/catalog.ts). Ашық (кірусіз), 30 с кэштеледі.
export type Kind = 'food' | 'coffee' | 'hair';
export const KINDS: Kind[] = ['food', 'coffee', 'hair'];

export type Day = { on: boolean; open: string; close: string };
export type Hours = { daily?: [string, string]; days?: Day[] } | null;
export type Holiday = { name: string; from: string; to: string; closed: boolean; open?: string; close?: string };

export type SrvBranch = { id: string; address: string; lat: number | null; lng: number | null; hours: Hours; is247?: boolean; closedUntil?: string | null; closedReason?: string | null; holidays?: Holiday[]; allowsCourier: boolean; phone?: string | null };
export type SrvVenue = {
  slug: string; name: string; kind: Kind; city: string; rating: number | null; reviewsCount: number;
  acceptsPreorder: boolean; about: string | null; aboutRu?: string | null; aboutEn?: string | null; trust: number | null; branches: SrvBranch[]; logoUrl?: string | null; coverUrl?: string | null;
};
export type SrvOffer = {
  slug: string; venueSlug: string; title: string; titleRu: string | null; /** Ағылшынша атау (42-құжат, міндетті емес; ескі сервер бермейді) */ titleEn?: string | null; category: string | null; kind: Kind;
  unitName: string; units: number; price: number; regularUnitPrice: number; validDays: number;
  sizes: { units: number; price: number }[] | null;
  details: OfferDetails | null;
  rules: { planOnly?: boolean; /** false — мекеме алдын ала тапсырысты өшірген: тек кассадағы QR */ preorder?: boolean; /** false — мекеме мерзімді ұзартуды өшірген */ extend?: boolean; installment?: number[]; branches?: string[] | null; offPeak?: { days: number[]; from: string; to: string; pct: number } } | null;
  limit: { monthly: number | null; left: number | null; perUser: number | null } | null;
  photos: string[]; promoted: boolean; status: 'active' | 'ended';
  stats: { sold: number; active: number }; saleUntil: string | null; createdAt: string;
};
export type Catalog = { venues: SrvVenue[]; offers: SrvOffer[] };

/** Сипаттама сегменттері: мәтін, { g } — жасыл (артықшылық), { b } — көк (маңызды) */
export type Seg = string | { g: string } | { b: string };
export type OfferDetails = {
  packName?: string | null; packNameRu?: string | null; packNameEn?: string | null; promo?: 'hot' | 'top' | null; keywords?: string[] | null;
  composition?: string | null; compositionRu?: string | null; compositionEn?: string | null; about?: string | Seg[] | null; aboutRu?: string | Seg[] | null; aboutEn?: string | Seg[] | null;
  includes?: Seg[] | null; use?: string | null; take?: string | null; service?: string | null; duration?: string | null;
  /** Ағылшынша мен орысшасы (42-құжат, Патша 2026-12-24): бастапқы пакеттерде миграциямен толтырылады; жоқ болса — en → ru → kk */
  includesRu?: Seg[] | null; includesEn?: Seg[] | null; useRu?: string | null; useEn?: string | null; takeRu?: string | null; takeEn?: string | null;
  /** Пакетке кірмейтіні (Патша, 2026-12-28): әр жолы бөлек, «Сироп кірмейді» */
  excludes?: string | null; excludesRu?: string | null; excludesEn?: string | null;
  serviceRu?: string | null; serviceEn?: string | null; durationRu?: string | null; durationEn?: string | null;
  portion?: { unit: string; value: number } | null; bonus?: string | null; bonusRu?: string | null; bonusEn?: string | null; perk?: string | null; perkRu?: string | null; perkEn?: string | null;
  choices?: OfferChoice[] | null;
};
/** Тапсырыста таңдалатын нәрсе (соус, сусын…): әр топтан біреу */
export type OfferChoice = { key: string; title: string; titleRu?: string | null; titleEn?: string | null; items: string[]; itemsRu?: string[] | null; itemsEn?: string[] | null };
