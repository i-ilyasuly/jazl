// Тапсырыстағы таңдау (Figma O1-A / P1-A «Соус» чиптері): ұсыныстың details.choices бойынша (соус, сусын…).
// Әр топтан бірін таңдайды (әдепкі — біріншісі), серверге KK мәні жіберіледі (сервер екі тілді де қабылдайды).
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { FilterChip } from '@/catalog/Filters';
import type { OfferChoice } from '@/catalog/types';
import { useT } from '@/i18n';
import { Text } from '@/ui/Text';

/** init — алдыңғы беттен келген таңдау (JSON), мысалы «Тапсырыс» → «Күнін таңдау» */
export function useOfferChoices(offerSlug: string | undefined, init?: string) {
  const cat = useCatalog();
  const list: OfferChoice[] = useMemo(() => cat.data?.offers.find((o) => o.slug === offerSlug)?.details?.choices ?? [], [cat.data, offerSlug]);
  const [pick, setPick] = useState<Record<string, string>>(() => { try { return init ? (JSON.parse(init) as Record<string, string>) : {}; } catch { return {}; } });
  // Әр топ: таңдалғаны (жарамды болса), әйтпесе біріншісі
  const value = useMemo(() => (list.length ? Object.fromEntries(list.map((ch) => [ch.key, pick[ch.key] && ch.items.includes(pick[ch.key]) ? pick[ch.key] : ch.items[0]])) : undefined), [list, pick]);
  return { list, value, set: (k: string, v: string) => setPick((p) => ({ ...p, [k]: v })) };
}

export function ChoicePicker({ list, value, onPick }: { list: OfferChoice[]; value: Record<string, string> | undefined; onPick: (k: string, v: string) => void }) {
  const { lang } = useT();
  if (!list.length) return null;
  return (
    <>
      {list.map((ch) => (
        <View key={ch.key} style={{ gap: 10 }} testID={`choice-${ch.key}`}>
          <Text size={20} weight="semibold" style={s.h}>{lang === 'ru' && ch.titleRu ? ch.titleRu : ch.title}</Text>
          <View style={s.wrap} accessibilityRole="radiogroup">
            {ch.items.map((it, i) => (
              <FilterChip key={it} label={lang === 'ru' && ch.itemsRu?.[i] ? ch.itemsRu[i] : it} on={value?.[ch.key] === it} onPress={() => onPick(ch.key, it)} testID={`choice-${ch.key}-${i}`} />
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

/** Шарттар жолы үшін: «Сырлы · Барбекю · …» */
export const choiceItems = (ch: OfferChoice, lang: string) => (lang === 'ru' && ch.itemsRu?.length ? ch.itemsRu : ch.items).join(' · ');

const s = StyleSheet.create({
  h: { marginTop: 4, marginLeft: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
