// Ұсыныс беті (Figma 04) — 3-кезеңде. Әзірге: атауы және белгі.
import { useLocalSearchParams } from 'expo-router';

import { useCatalogModel } from '@/catalog/api';
import { Placeholder } from '@/ui/Placeholder';

export default function OfferScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { model } = useCatalogModel();
  const o = model?.offers.find((x) => x.slug === slug);
  return <Placeholder title="Ұсыныс" stage={3} back note={o ? `${o.name} · ${o.venueName}` : undefined} />;
}
