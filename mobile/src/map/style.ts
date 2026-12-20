// Android Google Maps стилі (Патша, 2026-12-20): картада тек Medeo белгілері — Google-дың өз орындары (дүкен, сауда орталығы,
// мекемелер) мен көлік аялдамаларының белгішелері жасырылады. Көше атаулары қалады (жол табу үшін).
// Android-та `showsPointsOfInterests` жұмыс істемейді, сондықтан JSON стиль. JSON стиль түнгі режимді (mapColorScheme) басады —
// түнгі түстерді өзіміз береміз (Google «Night» үлгісіне жақын, Duet күңгірт фонына сай).
type Rule = { featureType?: string; elementType?: string; stylers: Record<string, string | number>[] };

const HIDE: Rule[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }] }, // саябақтардың жасыл аумағы қалады
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
];

const NIGHT: Rule[] = [
  { elementType: 'geometry', stylers: [{ color: '#1d2027' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a8f98' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1d2027' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2c303a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1f2a26' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c303a' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#22252c' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3f4b' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#262a32' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f1a2a' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4d5a6b' }] },
];

export const mapStyle = (dark: boolean): Rule[] => (dark ? [...NIGHT, ...HIDE] : HIDE);
