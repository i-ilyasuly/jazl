// Пікірлер — Duet 2 · 05 v2-a (900:4617): қорытынды + жолақтар + көлденең пікірлер; «Барлығы ›» — толық тізім парағы (аты, жұлдыз, уақыт, белгілер, мәтін, мекеме жауабы).
// Әзірге (Патша, 2026-11-30): нақты пікір жоқ ұсыныста үлгі пікірлер көрінеді (әзірлеу нұсқасында, пилотқа дейін) — суреттері ұсыныстың
// өз фотолары. Нақты пікір пайда болғанда — тек нақтылары.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DEMO_REVIEWS } from '@/catalog/dict';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

export type Review = { name: string; stars: number; tags: string[]; text: string | null; reply: string | null; at: string };
export type ReviewsData = { count: number; avg: number | null; reviews: Review[] };

const DAY = 86_400_000;
// Үлгі пікірлер (тек әзірлеу нұсқасында, нақты пікір жоқ болса)
export function demoReviews(now: number): ReviewsData {
  const list: Review[] = DEMO_REVIEWS.map((r) => ({ ...r, at: new Date(now - r.daysAgo * DAY).toISOString() }));
  return { count: 23, avg: 4.8, reviews: list };
}

function Stars({ n, size = 12 }: { n: number; size?: number }) {
  return <View style={{ flexDirection: 'row', gap: 1 }}>{[1, 2, 3, 4, 5].map((k) => <Icon key={k} name={k <= n ? 'starFill' : 'starLine'} size={size} color={k <= n ? 'warning' : 'line'} />)}</View>;
}

/** Duet 2 · 05 v2-a «Пікірлер» (900:4617): тақырып 20 bold + «Барлығы ›» 14 semibold accentInk; қорытынды карточка (surface + 1px line, r16, p16, биіктігі 100):
 *  орташа 34 bold · ★★★★★ 12 semibold warning · «N бағалау» 12 ink2 (ені 90) + 5 жолақ (сан 12 medium ink2 · жол 6 surface2, толғаны warning · саны 12 medium ink3);
 *  астында көлденең пікірлер (270, surface + line, r16, p14, аралық 8): аватар 32 accentSoft + әріп 13 semibold accentInk, аты 14 semibold, уақыты 12 ink3,
 *  жұлдыздар 12 semibold warning, мәтін 14/20.
 *  Жолақтар — серверден келген соңғы 50 пікір бойынша; барлық баға сонда болмаса (50-ден көп), сандар жасырылып, тек үлес көрсетіледі.
 *  rateFrom — клиенттің осы ұсыныс бойынша пайдаланған, әлі бағаланбаған пакеті: «Бірінші болып бағалау» сол пакет бетінің бағалауын ашады. */
export function ReviewsV2({ data, now, rateFrom }: { data: ReviewsData | undefined; now: number; rateFrom?: string | null }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [open, setOpen] = useState(false);
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const has = Boolean(data && data.count > 0 && data.avg != null);
  const list = data?.reviews ?? [];
  const full = has && list.length >= data!.count; // барлық баға тізімде бар ма
  const dist = [5, 4, 3, 2, 1].map((n) => list.filter((r) => r.stars === n).length);
  const max = Math.max(1, list.length);
  const texts = list.filter((r) => r.text?.trim()).slice(0, 5);
  const box = { backgroundColor: c.dSurface, borderWidth: 1, borderColor: c.line, borderRadius: z(16) };
  return (
    <View style={{ paddingTop: z(20), gap: z(12) }} testID="offer-reviews">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text exact size={20} weight="bold" tracking={0} style={{ flex: 1 }} accessibilityRole="header">{t('Пікірлер')}</Text>
        {has ? (
          <Pressable testID="reviews-all" accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={8}>
            <Text exact size={14} weight="semibold" tracking={0} color="accentInk">{`${t('Барлығы')} ›`}</Text>
          </Pressable>
        ) : null}
      </View>
      {has ? (
        <>
          <View style={[box, { flexDirection: 'row', alignItems: 'center', gap: z(16), padding: z(16), minHeight: z(100) }]} testID="reviews-summary">
            <View style={{ width: z(90), alignItems: 'center', gap: z(2) }}>
              <Text exact size={34} weight="bold" tracking={0}>{String(data!.avg).replace('.', ',')}</Text>
              <Text exact size={12} weight="semibold" tracking={0} color="warning">{'★'.repeat(Math.round(data!.avg ?? 0))}</Text>
              <Text exact size={12} tracking={0} color="ink2">{tt('{0} бағалау', [data!.count])}</Text>
            </View>
            <View style={{ flex: 1, gap: z(6) }}>
              {dist.map((n, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: z(8) }} testID={`reviews-bar-${5 - i}`}>
                  <Text exact size={12} weight="medium" tracking={0} color="ink2" style={{ width: z(8) }}>{5 - i}</Text>
                  <View style={{ flex: 1, height: z(6), borderRadius: 999, backgroundColor: c.surface2, overflow: 'hidden' }}>
                    <View style={{ width: `${(n / max) * 100}%`, height: '100%', borderRadius: 999, backgroundColor: c.warning }} />
                  </View>
                  {full ? <Text exact size={12} weight="medium" tracking={0} color="ink3" tabular style={{ minWidth: z(16), textAlign: 'right' }}>{n}</Text> : null}
                </View>
              ))}
            </View>
          </View>
          {texts.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -z(20) }} contentContainerStyle={{ gap: z(12), paddingHorizontal: z(20) }}>
              {texts.map((r, i) => (
                <Pressable key={i} testID={`review-${i}`} onPress={() => setOpen(true)} scaleTo={0.99} style={[box, { width: z(270), padding: z(14), gap: z(8) }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(10) }}>
                    <View style={{ width: z(32), height: z(32), borderRadius: 999, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Text exact size={13} weight="semibold" tracking={0} color="accentInk">{r.name.charAt(0)}</Text>
                    </View>
                    <View style={{ flexShrink: 1 }}>
                      <Text exact size={14} weight="semibold" tracking={0} numberOfLines={1}>{r.name}</Text>
                      <Text exact size={12} tracking={0} color="ink3">{ago(r.at, now, tt, t)}</Text>
                    </View>
                  </View>
                  <Text exact size={12} weight="semibold" tracking={0} color="warning">{'★'.repeat(r.stars)}</Text>
                  <Text exact size={14} lineHeight={20} tracking={0} numberOfLines={4}>{r.text}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </>
      ) : (
        <View style={[box, { padding: z(16), gap: z(8) }]}>
          <Text size={15} color="ink3">{rateFrom ? t('Әлі пікір жоқ — бірінші болып бағалаңыз') : t('Әлі пікір жоқ. Пакетті пайдаланған соң бірінші болып бағалай аласыз')}</Text>
          {rateFrom ? (
            <Pressable testID="reviews-first" onPress={() => router.push({ pathname: '/pack/[id]', params: { id: rateFrom, rate: '1' } })} style={[s.first, { backgroundColor: c.ink }]} accessibilityRole="button">
              <Icon name="starFill" size={z(16)} color="warning" />
              <Text size={14} weight="semibold" color="bg">{t('Бағалау')}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      <ReviewsSheet data={data} now={now} open={open} onClose={() => setOpen(false)} />
    </View>
  );
}

/** Пікірлер парағы (Патша, 2026-12-01: «тым әзіреленген, Instagram-дағыдай болсын», свайп индикаторы жоқ):
 *  ортадағы шағын тақырып, жұқа бөлгіш, кіші аватар (32), аты + уақыты бір жолда, жұлдыздар кіші, мәтін 14, бөлгіштерсіз */
function ReviewsSheet({ data, now, open, onClose }: { data: ReviewsData | undefined; now: number; open: boolean; onClose: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  return (
    <Sheet open={open} onClose={onClose} grabber={false}>
      {data ? (
        <View testID="reviews-sheet">
          <View style={[s.igHead, { borderBottomColor: c.line }]}>
            <Text size={16} weight="bold" align="center">{t('Пікірлер')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Stars n={Math.round(data.avg ?? 0)} size={13} />
              <Text size={13} weight="semibold">{String(data.avg ?? '').replace('.', ',')}</Text>
              <Text size={13} color="ink3">{`· ${tt('{0} бағалау', [data.count])}`}</Text>
            </View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 520, marginHorizontal: -4 }} contentContainerStyle={{ paddingHorizontal: 0, paddingTop: 14, gap: 18, paddingBottom: 8 }}>
            {data.reviews.map((r, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={[s.ava, { backgroundColor: c.accentSoft }]}><Text size={13} weight="semibold" color="accentInk">{r.name.charAt(0)}</Text></View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text size={13} weight="semibold">{r.name}</Text>
                    <Text size={12} color="ink3">{ago(r.at, now, tt, t)}</Text>
                  </View>
                  <Stars n={r.stars} size={11} />
                  {r.text ? <Text size={14} lineHeight={19}>{r.text}</Text> : null}
                  {r.tags.length ? <Text size={12} color="ink3">{r.tags.join(' · ')}</Text> : null}
                  {r.reply ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <View style={[s.replyBar, { backgroundColor: c.line }]} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text size={12} weight="semibold">{t('Мекеме жауабы')}</Text>
                        <Text size={13} color="ink2" lineHeight={18}>{r.reply}</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </Sheet>
  );
}

function ago(at: string, now: number, tt: (k: string, v: unknown[]) => string, t: (k: string) => string) {
  const d = Math.max(0, Math.floor((now - Date.parse(at)) / DAY));
  if (d === 0) return t('бүгін');
  if (d < 7) return tt('{0} күн бұрын', [d]);
  if (d < 30) return tt('{0} апта бұрын', [Math.floor(d / 7)]);
  return tt('{0} ай бұрын', [Math.floor(d / 30)]);
}

const s = StyleSheet.create({
  igHead: { paddingBottom: 10, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  replyBar: { width: 2, borderRadius: 1 },
  ava: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  first: { alignSelf: 'flex-start', height: 36, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
