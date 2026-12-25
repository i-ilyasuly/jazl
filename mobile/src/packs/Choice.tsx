// Тапсырыстағы таңдау (Figma O1-A / P1-A «Соус» чиптері): ұсыныстың details.choices бойынша (соус, сусын…).
// Әр топтан бірін таңдайды (әдепкі — біріншісі), серверге KK мәні жіберіледі (сервер екі тілді де қабылдайды).
// Duet (27-блок, 14 «Тапсырыс», Figma 834:9194 «Бөлім · Соус»): тақырып Duet/H3 + оң жақта Caption ink3 «біреуін таңдаңыз»,
// 10 төмен — чиптер бір жолда (сыймаса — көлденең айналады): шегініс 9/14, бұрыш 999, Duet/Body; таңдалғаны — accentSoft + 1,5 accent жиек,
// мәтіні accentInk; қалғаны — бет фоны + 1 line жиек. Аралық 8.
import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import type { OfferChoice } from '@/catalog/types';
import { content, useT, type Lang } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

/** init — алдыңғы беттен келген таңдау (JSON), мысалы «Тапсырыс» → «Күнін таңдау» */
export function useOfferChoices(offerSlug: string | undefined, init?: string, fallbackChoices?: OfferChoice[] | null) {
  const cat = useCatalog();
  const list: OfferChoice[] = useMemo(
    () => (fallbackChoices !== undefined ? (fallbackChoices ?? []) : (cat.data?.offers.find((o) => o.slug === offerSlug)?.details?.choices ?? [])),
    [cat.data, offerSlug, fallbackChoices],
  );
  const [pick, setPick] = useState<Record<string, string>>(() => { try { return init ? (JSON.parse(init) as Record<string, string>) : {}; } catch { return {}; } });
  // Әр топ: таңдалғаны (жарамды болса), әйтпесе біріншісі
  const value = useMemo(() => (list.length ? Object.fromEntries(list.map((ch) => [ch.key, pick[ch.key] && ch.items.includes(pick[ch.key]) ? pick[ch.key] : ch.items[0]])) : undefined), [list, pick]);
  return { list, value, set: (k: string, v: string) => setPick((p) => ({ ...p, [k]: v })) };
}

/** Бөлім тақырыбы (Figma «Тақырып»: Duet/H3 + оң жақта Caption ink3), биіктігі 26 */
export function SectionHead({ title, hint, right }: { title: string; hint?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text type="h3" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</Text>
      {right ?? (hint ? <Text type="caption" color="ink3">{hint}</Text> : null)}
    </View>
  );
}

/** Duet таңдау чипі (Figma «Чип · Сырлы»): таңдалғаны accentSoft + 1,5 accent, қалғаны — фон + 1 line */
export function DChip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <Pressable testID={testID} accessibilityRole="radio" aria-checked={on} aria-selected={on} accessibilityState={{ selected: on }} onPress={onPress} hitSlop={{ top: 4, bottom: 4 }}
      style={{ paddingVertical: sc(9, k), paddingHorizontal: sc(14, k), borderRadius: 999, backgroundColor: on ? c.accentSoft : c.dSurface, borderWidth: on ? 1.5 : 1, borderColor: on ? c.accent : c.cellLine }}>
      <Text type="body" color={on ? 'accentInk' : 'ink'} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function ChoicePicker({ list, value, onPick }: { list: OfferChoice[]; value: Record<string, string> | undefined; onPick: (k: string, v: string) => void }) {
  const { t, lang } = useT();
  const k = usePageScale();
  if (!list.length) return null;
  return (
    <>
      {list.map((ch) => (
        <View key={ch.key} style={{ gap: sc(10, k) }} testID={`choice-${ch.key}`}>
          <SectionHead title={choiceTitle(ch, lang)} hint={t('біреуін таңдаңыз')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup"
            style={{ marginHorizontal: -sc(16, k), flexGrow: 0 }} contentContainerStyle={{ gap: sc(8, k), paddingHorizontal: sc(16, k), alignItems: 'flex-start' }}>
            {ch.items.map((it, i) => (
              <DChip key={it} label={choiceItem(ch, i, lang) ?? it} on={value?.[ch.key] === it} onPress={() => onPick(ch.key, it)} testID={`choice-${ch.key}-${i}`} />
            ))}
          </ScrollView>
        </View>
      ))}
    </>
  );
}

/** Таңдау тобының атауы тілге қарай (ағылшыншасы жоқ болса — орысшасы, ол да жоқ болса — қазақшасы) */
export const choiceTitle = (ch: OfferChoice, lang: Lang) => content(lang, ch.title, ch.titleRu, ch.titleEn);
/** Таңдаудың бір нұсқасы тілге қарай; табылмаса null (шақырушы қазақшасын көрсетеді) */
export const choiceItem = (ch: OfferChoice | undefined, i: number, lang: Lang): string | null =>
  !ch || i < 0 ? null : content(lang, ch.items[i] ?? '', ch.itemsRu?.[i], ch.itemsEn?.[i]) || null;
/** Шарттар жолы үшін: «Сырлы · Барбекю · …» */
export const choiceItems = (ch: OfferChoice, lang: Lang) => ch.items.map((it, i) => choiceItem(ch, i, lang) ?? it).join(' · ');
