// Android Google Maps стилі (Патша, 2026-12-20): картада тек Medeo белгілері — Google-дың өз орындары (дүкен, сауда орталығы,
// мекемелер) мен көлік аялдамаларының белгішелері жасырылады. Көше атаулары қалады (жол табу үшін).
// Android-та `showsPointsOfInterests` жұмыс істемейді, сондықтан JSON стиль. JSON стиль түнгі режимді (mapColorScheme) басады —
// түнгі түстерді өзіміз береміз (Google «Night» үлгісіне жақын, Duet күңгірт фонына сай).
import { mapNight } from '@/theme/tokens';

type Rule = { featureType?: string; elementType?: string; stylers: Record<string, string | number>[] };

const HIDE: Rule[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }] }, // саябақтардың жасыл аумағы қалады
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
];

const NIGHT: Rule[] = [
  { elementType: 'geometry', stylers: [{ color: mapNight.ground }] },
  { elementType: 'labels.text.fill', stylers: [{ color: mapNight.label }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: mapNight.ground }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: mapNight.admin }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: mapNight.park }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: mapNight.road }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: mapNight.roadStroke }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: mapNight.highway }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: mapNight.transit }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: mapNight.water }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: mapNight.waterLabel }] },
];

export const mapStyle = (dark: boolean): Rule[] => (dark ? [...NIGHT, ...HIDE] : HIDE);
