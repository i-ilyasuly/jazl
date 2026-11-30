// /v1/catalog жауабы (backend/src/routes/catalog.ts). Ашық (кірусіз), 30 с кэштеледі.
export type Kind = 'food' | 'coffee' | 'hair';
export const KINDS: Kind[] = ['food', 'coffee', 'hair'];

export type Day = { on: boolean; open: string; close: string };
export type Hours = { daily?: [string, string]; days?: Day[] } | null;

export type SrvBranch = { id: string; address: string; lat: number | null; lng: number | null; hours: Hours; allowsCourier: boolean };
export type SrvVenue = {
  slug: string; name: string; kind: Kind; city: string; rating: number | null; reviewsCount: number;
  acceptsPreorder: boolean; about: string | null; trust: number | null; branches: SrvBranch[];
};
export type SrvOffer = {
  slug: string; venueSlug: string; title: string; titleRu: string | null; category: string | null; kind: Kind;
  unitName: string; units: number; price: number; regularUnitPrice: number; validDays: number;
  sizes: { units: number; price: number }[] | null;
  details: { packName?: string | null; packNameRu?: string | null; promo?: 'hot' | 'top' | null; keywords?: string[] | null; composition?: string | null; compositionRu?: string | null } | null;
  photos: string[]; promoted: boolean; status: 'active' | 'ended';
  stats: { sold: number; active: number }; saleUntil: string | null; createdAt: string;
};
export type Catalog = { venues: SrvVenue[]; offers: SrvOffer[] };
