import type { LatLng, VenueVM } from '@/catalog/model';

export type Pin = VenueVM & { lat: number; lng: number };
export type MapCanvasProps = {
  pins: Pin[];
  selected: string | null;
  onSelect: (slug: string | null) => void;
  me: LatLng | null;
  dark: boolean;
  /** Картаның төменгі шегінен жоғары жабық аймақ (карточка, таб): «Менің орным» ортасы соған қарай */
  bottomInset: number;
};
export type MapCanvasHandle = { focus: (p: LatLng, zoomIn?: boolean) => void };
