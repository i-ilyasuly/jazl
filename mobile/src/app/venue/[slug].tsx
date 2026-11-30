// Мекеме беті (Figma 12) — 3-кезеңде. Әзірге: атауы және белгі.
import { useLocalSearchParams } from 'expo-router';

import { useCatalogModel } from '@/catalog/api';
import { Placeholder } from '@/ui/Placeholder';

export default function VenueScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { model } = useCatalogModel();
  return <Placeholder title="Мекеме" stage={3} back note={model?.venues.find((x) => x.slug === slug)?.name} />;
}
