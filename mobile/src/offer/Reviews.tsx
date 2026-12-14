// Пікірлер (Figma 04 «Пікірлер рейтингі (Kaspi үлгісі)» + «толық пікірлер блогы»): «Пікірлер», ★ 4,8 /5, «23 бағалау · 19 пікір»,
// оң жақта пікір фотолары (72, бұрыш 12, қабаттасып) + «+N»; басқанда — толық тізім парағы (аты, жұлдыз, уақыт, белгілер, мәтін, мекеме жауабы).
// Әзірге (Патша, 2026-11-30): нақты пікір жоқ ұсыныста үлгі пікірлер көрінеді (әзірлеу нұсқасында, пилотқа дейін) — суреттері ұсыныстың
// өз фотолары. Нақты пікір пайда болғанда — тек нақтылары.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DEMO_REVIEWS } from '@/catalog/dict';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { sc, usePageScale, useScaled } from '@/ui/scale';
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

/** rateFrom — клиенттің осы ұсыныс бойынша пайдаланған, әлі бағаланбаған пакеті: «Бірінші болып бағалау» сол пакет бетінің бағалауын ашады.
 *  Пікірді тек пайдаланған клиент қалдырады (бір пакетке бір рет — сервер ережесі). */
export function ReviewsBlock({ data, photos, now, rateFrom }: { data: ReviewsData | undefined; photos: string[]; now: number; rateFrom?: string | null }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [open, setOpen] = useState(false);
  const has = Boolean(data && data.count > 0 && data.avg != null);
  const texts = data?.reviews.filter((r) => r.text?.trim()).length ?? 0;
  const pics = photos.slice(0, 3);
  const more = Math.max(0, (data?.count ?? 0) - pics.length - 8);
  const k = usePageScale();
  const S = useScaled(s);
  return (
    <>
      <Pressable testID="offer-reviews" disabled={!has} onPress={() => setOpen(true)} scaleTo={0.99} style={[S.card, { backgroundColor: c.dSurface }]}>
        <View style={{ gap: sc(4, k), flex: 1 }}>
          <Text size={14} weight="medium" color="ink2">{t('Пікірлер')}</Text>
          {has ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: sc(6, k) }}>
                <View style={{ alignSelf: 'center' }}><Icon name="starFill" size={sc(22, k)} color="warning" /></View>
                <Text size={32} weight="bold">{String(data!.avg).replace('.', ',')}</Text>
                <Text size={15} color="ink3">/5</Text>
              </View>
              <Text size={13} color="ink3" lineHeight={18}>{`${tt('{0} бағалау', [data!.count])}\n${tt('{0} пікір', [texts])}`}</Text>
            </>
          ) : (
            <View style={{ gap: sc(8, k) }}>
              <Text size={15} color="ink3">{rateFrom ? t('Әлі пікір жоқ — бірінші болып бағалаңыз') : t('Әлі пікір жоқ. Пакетті пайдаланған соң бірінші болып бағалай аласыз')}</Text>
              {rateFrom ? (
                <Pressable testID="reviews-first" onPress={() => router.push({ pathname: '/pack/[id]', params: { id: rateFrom, rate: '1' } })} style={[S.first, { backgroundColor: c.ink }]} accessibilityRole="button">
                  <Icon name="starFill" size={sc(16, k)} color="warning" />
                  <Text size={14} weight="semibold" color="bg">{t('Бағалау')}</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
        {has && pics.length ? (
          <View style={S.pics}>
            {pics.map((u, i) => <Image key={u + i} source={{ uri: u }} style={[S.pic, { marginLeft: i ? sc(-26, k) : 0, borderColor: c.dSurface }]} contentFit="cover" />)}
            {more > 0 ? <View style={[S.pic, S.more, { marginLeft: sc(-26, k), borderColor: c.dSurface }]}><Text size={17} weight="bold" style={{ color: '#FFFFFF' }}>{`+${more}`}</Text></View> : null}
          </View>
        ) : null}
      </Pressable>
      {/* Пікірлер парағы (Патша, 2026-12-01: «тым әзіреленген, Instagram-дағыдай болсын», свайп индикаторы жоқ):
          ортадағы шағын тақырып, жұқа бөлгіш, кіші аватар (32), аты + уақыты бір жолда, жұлдыздар кіші, мәтін 14, бөлгіштерсіз */}
      <Sheet open={open} onClose={() => setOpen(false)} grabber={false}>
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
            <ScrollView style={{ maxHeight: 520, marginHorizontal: -4 }} contentContainerStyle={{ paddingHorizontal: 0, paddingTop: 14, gap: 18, paddingBottom: 8 }}>
              {data.reviews.map((r, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={[s.ava, { backgroundColor: c.violetSoft }]}><Text size={13} weight="bold" color="violet">{r.name.charAt(0)}</Text></View>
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
    </>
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
  card: { borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 16, paddingBottom: 16, paddingLeft: 16, paddingRight: 12 },
  pics: { flexDirection: 'row' },
  pic: { width: 72, height: 72, borderRadius: 12, borderWidth: 2, overflow: 'hidden' },
  more: { backgroundColor: '#121211', alignItems: 'center', justifyContent: 'center' },
  rev: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  igHead: { paddingBottom: 10, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  replyBar: { width: 2, borderRadius: 1 },
  ava: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tag: { borderRadius: 8, paddingVertical: 4, paddingHorizontal: 8 },
  reply: { borderRadius: 12, padding: 10, gap: 4 },
  first: { alignSelf: 'flex-start', height: 36, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
