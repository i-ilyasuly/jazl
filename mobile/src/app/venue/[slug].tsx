// Мекеме беті (Figma 12 «A — Мекеме беті · Классикалық», A1 «Хабарлама: рұқсат сұрау», A2 «Хабарлама: қосулы»).
// Фото 300 + артқа / бөлісу (40% қара шыны) → логотип 64 → бас карточка (атауы 28, санат · қала, ★ рейтинг · км · Ашық/Жабық · жабылу уақыты,
// 4 әрекет: Бағыт · Қоңырау · Бөлісу · Хабарла) → «Ұсыныстар» (жазылым карточкалары) + «Пакет барлық филиалда жарамды» → «Туралы» →
// кесте, мекенжай + карта, филиалдар → пікірлер → «Мәселе туралы жазу».
// «Хабарла»: бірінші басқанда рұқсат парағы (A1), қосылған соң жасыл «Қосулы» және тост (A2); қайта басса — өшеді (POST /v1/venues/:slug/follow).
// Push-хабарлама рұқсаты (жүйелік) 6-кезеңде қосылады — әзірге жазылу серверде сақталады, хабар Telegram/қосымша ішінде келеді.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, API_BASE } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useAppConfig } from '@/auth/api';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { closedText, fmtKm, isOpen } from '@/catalog/model';
import { OfferCard } from '@/catalog/OfferCard';
import type { Hours } from '@/catalog/types';
import { KIND_LABEL } from '@/home/parts';
import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { VerifiedBadge, isVerified } from '@/ui/Verified';
import { BAR, HeroOverlay, ParallaxBar, ParallaxContent, useParallax } from '@/ui/Parallax';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

const CITY: Record<string, string> = { karaganda: 'Қарағанды', astana: 'Астана', almaty: 'Алматы' };

function hoursText(h: Hours, t: (k: string) => string): { schedule: string | null; closes: string | null } {
  if (!h) return { schedule: null, closes: null };
  if (Array.isArray(h.daily)) return { schedule: `${t('Күн сайын')} ${h.daily[0]}–${h.daily[1]}`, closes: h.daily[1] };
  if (Array.isArray(h.days) && h.days.length === 7) {
    const dow = (new Date().getDay() + 6) % 7, d = h.days[dow];
    const same = h.days.every((x) => x.on && x.open === h.days![0].open && x.close === h.days![0].close);
    return { schedule: same ? `${t('Күн сайын')} ${d.open}–${d.close}` : d.on ? `${t('Бүгін')} ${d.open}–${d.close}` : t('Бүгін жабық'), closes: d.on ? d.close : null };
  }
  return { schedule: null, closes: null };
}

const VENUE_HERO = 300;

export default function VenueScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { c, scheme } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const { status, requireAuth } = useAuth();
  const cfg = useAppConfig();
  const cat = useCatalog();
  const { model } = useCatalogModel();
  const v = cat.data?.venues.find((x) => x.slug === slug);
  const vm = model?.venues.find((x) => x.slug === slug);
  const offers = useMemo(() => (model?.offers ?? []).filter((o) => o.venueSlug === slug), [model, slug]);
  const follows = useQuery({ queryKey: ['follows'], queryFn: () => api.get<{ items: { slug: string }[] }>('/v1/follows').then((r) => r.items.map((x) => x.slug)), enabled: status === 'signedIn' });
  const reviews = useQuery({
    queryKey: ['venue-reviews', slug, offers.map((o) => o.slug).join(',')],
    queryFn: async () => (await Promise.all(offers.map((o) => api.get<{ reviews: { name: string; stars: number; text: string | null; at: string }[] }>(`/v1/catalog/reviews?offer=${o.slug}`, { auth: false }))))
      .flatMap((r) => r.reviews).filter((r) => r.text?.trim()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10),
    enabled: offers.length > 0,
  });
  const [ask, setAsk] = useState(false);
  const heroV = useSharedValue(VENUE_HERO);
  const px = useParallax(heroV);
  const following = (follows.data ?? []).includes(slug);

  if (!v) {
    return <View style={{ flex: 1, backgroundColor: c.homeBg }}><Skeleton height={VENUE_HERO} radius={0} /><View style={{ padding: 16, gap: 12 }}><Skeleton height={34} width="60%" /><Skeleton height={68} /></View></View>;
  }
  const branch = vm?.branch ?? v.branches[0] ?? null;
  const open = branch ? isOpen(branch.hours) : null;
  const ht = hoursText(branch?.hours ?? null, t);
  const cover = v.coverUrl ?? offers[0]?.photo ?? null;
  const phone = v.branches.find((b) => b.phone)?.phone ?? null;
  const directions = () => {
    if (!branch?.lat || !branch.lng) return;
    const ll = `${branch.lat},${branch.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(v.name)})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };
  const shareIt = () => { void Share.share({ message: `${v.name} · Medeo\n${API_BASE}/v/${slug}` }).catch(() => undefined); };
  const setFollow = async (on: boolean) => {
    try {
      await api.post(`/v1/venues/${encodeURIComponent(slug)}/follow`, { on });
      qc.setQueryData(['follows'], (x: string[] | undefined) => (on ? [...(x ?? []), slug] : (x ?? []).filter((s2) => s2 !== slug)));
      toast(on ? t('Жаңа ұсыныс шықса, хабарлаймыз') : t('Хабарлама өшірілді'));
    } catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
  };
  const onFollow = () => { if (!requireAuth()) return; if (following) void setFollow(false); else setAsk(true); };
  const support = cfg.data?.support.telegram;
  // Сұр блок ішіндегі элемент: жарықта ақ + жұқа жиек (D), қараңғыда бұрынғыдай fill (#2A2A2C #1C1C1E үстінде көрінеді)
  const inner = scheme === 'dark' ? { backgroundColor: c.fill } : { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line };
  const actions: [IconName, string, () => void, string, boolean?][] = [
    ['pinLine', t('Бағыт'), directions, 'venue-dir'],
    ['phone', t('Қоңырау'), () => (phone ? void Linking.openURL(`tel:${phone}`) : toast(t('Мекеме телефонын әлі қоспаған'), 'error')), 'venue-call'],
    ['share', t('Бөлісу'), shareIt, 'venue-share'],
    ['bell', following ? t('Қосулы') : t('Хабарла'), onFollow, 'venue-follow', following],
  ];

  return (
    // D түс шешімі (Патша 2026-12-14, Figma 12 «· D»): бет ақ (homeBg); бас блок, карточкалар, «Туралы», «Ақпарат», «Пікірлер», «Көмек» —
    // homeContainer; сұр блок ішіндегі әрекет плиткалары мен пікір көпіршіктері жарықта ақ + жұқа жиек (сұр үстінде сұр жоғалмасын), қараңғыда fill.
    <View style={{ flex: 1, backgroundColor: c.homeBg }} testID="venue">
      {/* Параллакс тақырып (ui/Parallax, Патша 2026-12-04): ұсыныс бетімен бір сезім — созылу, баяу кету, әйнек жолақ */}
      <Animated.ScrollView onScroll={px.onScroll} {...px.touch} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={{ paddingBottom: ins.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <ParallaxContent style={px.contentStyle}>
        <Animated.View style={[{ height: VENUE_HERO, backgroundColor: c.orangeSoft }, px.heroStyle]}>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
          <HeroOverlay top={ins.top} shadeStyle={px.shadeStyle} />
        </Animated.View>
        <View style={s.content}>
          {/* Бас карточка: үстіңгі бұрыштары 24, астыңғысы 16 */}
          <View style={[s.head, { backgroundColor: c.homeContainer }]}>
            {/* 35-құжат 3.8: 4,3★ ережесінен өткен мекеме — көк мөр, үстінен жарық өтеді */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28 }}>
              <Text size={28} weight="bold" accessibilityRole="header" style={{ flexShrink: 1 }}>{v.name}</Text>
              {isVerified(v.rating) ? <VerifiedBadge size={22} testID="venue-verified" /> : null}
            </View>
            <Text size={15} color="ink2">{`${t(KIND_LABEL[v.kind])} · ${t(CITY[v.city] ?? v.city)}`}</Text>
            <View style={s.meta}>
              {v.rating ? <><Icon name="star" size={16} /><Text size={14} weight="bold">{String(v.rating).replace('.', ',')}</Text><Text size={14} color="ink2">{`(${v.reviewsCount})`}</Text></> : null}
              {vm?.km != null ? <Text size={14} color="ink2">{`·  ${fmtKm(vm.km)}`}</Text> : null}
              {open != null ? <Text size={14} weight="semibold" color={open ? 'greenInk' : 'red'}>{`·  ${open ? t('Ашық') : (closedText(branch!.hours, lang) ?? t('Жабық'))}`}</Text> : null}
              {open && ht.closes ? <Text size={14} color="ink2">{tt('{0}-ге дейін', [ht.closes])}</Text> : null}
            </View>
            <View style={s.actions}>
              {actions.map(([icon, label, fn, id, on]) => (
                <Pressable key={id} testID={id} accessibilityLabel={label} onPress={fn} style={[s.action, on ? { backgroundColor: c.greenSoft } : inner]}>
                  <Icon name={icon} size={22} color={on ? 'greenInk' : 'ink'} />
                  <Text size={13} weight="semibold" color={on ? 'greenInk' : 'ink'} numberOfLines={1}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {/* Логотип (64, бұрыш 18, ақ жиек 4) — фото мен бас карточканың шекарасында */}
          <View pointerEvents="none" style={s.logoWrap}>
            <View style={[s.logo, { backgroundColor: c.orangeInk }]}>
              {v.logoUrl ? <Image source={{ uri: v.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Text size={30} weight="bold" style={{ color: '#FFFFFF' }}>{v.name.charAt(0)}</Text>}
            </View>
          </View>


          {/* Ұсыныстар */}
          <View style={{ gap: 10, paddingTop: 12, paddingBottom: 4 }}>
            <View style={s.secHead}>
              <Text size={18} weight="bold" accessibilityRole="header" style={{ flex: 1 }}>{t('Ұсыныстар')}</Text>
              <Text size={14} weight="semibold" color="ink2">{offers.length}</Text>
            </View>
            {offers.map((o) => <OfferCard key={o.slug} o={o} inVenue tone="flat" />)}
            {v.branches.length > 1 ? (
              <View style={[s.note, { backgroundColor: c.fill }]}>
                <Icon name="branches" size={18} />
                <Text size={13} weight="medium">{t('Пакет барлық филиалда жарамды')}</Text>
              </View>
            ) : null}
          </View>

          {v.about?.trim() ? (
            <View style={[s.card, { backgroundColor: c.homeContainer, padding: 16, gap: 12 }]}>
              <Text size={18} weight="bold">{t('Туралы')}</Text>
              <Text size={15}>{v.about}</Text>
            </View>
          ) : null}

          {/* Ақпарат: кесте, мекенжай + карта, филиалдар */}
          <View style={[s.card, { backgroundColor: c.homeContainer, paddingHorizontal: 16, paddingVertical: 4 }]}>
            {ht.schedule ? <InfoRow icon="clock" title={t('Жұмыс кестесі')} sub={ht.schedule} line /> : null}
            {branch ? <InfoRow icon="pinLine" title={branch.address} sub={vm?.km != null ? fmtKm(vm.km) : undefined} onPress={directions} line={false} /> : null}
            {branch?.lat ? (
              <Pressable testID="venue-map" accessibilityLabel={t('Картада көрсету')} onPress={directions} scaleTo={0.99} style={[s.map, { backgroundColor: '#E8EEE6' }]}>
                <View style={[s.road, { top: 49, height: 7 }]} /><View style={[s.road, { top: 98, height: 6 }]} />
                <View style={[s.roadV, { left: 104, width: 17 }]} /><View style={[s.roadV, { left: 235, width: 14 }]} />
                <View style={[s.park]} />
                <View style={s.pin}><Icon name="pin" size={36} color="orange" /></View>
              </Pressable>
            ) : null}
            {v.branches.length > 1 ? <InfoRow icon="branches" title={tt('Барлық филиалдар · {0}', [v.branches.length])} line={false} /> : <View style={{ height: 12 }} />}
          </View>

          {/* Пікірлер */}
          <View style={[s.card, { backgroundColor: c.homeContainer, padding: 16, gap: 12 }]} testID="venue-reviews">
            <View style={s.secHeadIn}>
              <Text size={18} weight="bold" style={{ flex: 1 }}>{t('Пікірлер')}</Text>
              <Text size={14} weight="semibold" color="ink2">{tt('{0} бағалау', [v.reviewsCount])}</Text>
            </View>
            {v.rating ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text size={34} weight="bold">{String(v.rating).replace('.', ',')}</Text>
                <View style={{ flexDirection: 'row', gap: 2 }}>{[1, 2, 3, 4, 5].map((k) => <View key={k} style={{ opacity: k <= Math.round(v.rating ?? 0) ? 1 : 0.25 }}><Icon name="star" size={18} /></View>)}</View>
              </View>
            ) : null}
            {reviews.data?.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {reviews.data.map((r, i) => (
                  <View key={i} style={[s.review, inner]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text size={14} weight="semibold">{r.name}</Text>
                      <View style={{ flexDirection: 'row' }}>{[1, 2, 3, 4, 5].map((k) => <View key={k} style={{ opacity: k <= r.stars ? 1 : 0.25 }}><Icon name="star" size={12} /></View>)}</View>
                    </View>
                    <Text size={14} numberOfLines={3}>{r.text}</Text>
                  </View>
                ))}
              </ScrollView>
            ) : <Text size={14} color="ink2">{t('Әлі пікір жоқ')}</Text>}
          </View>

          {support ? (
            <View style={[s.card, { backgroundColor: c.homeContainer, paddingHorizontal: 16, paddingVertical: 4 }]}>
              <InfoRow icon="help" title={t('Мәселе туралы жазу')} onPress={() => void Linking.openURL(`https://t.me/${support.replace(/^@/, '')}`)} line={false} />
            </View>
          ) : null}
        </View>
        </ParallaxContent>
      </Animated.ScrollView>

      {/* тақырып (28 + жоғарғы шегініс 20+28) жолақ астына кірген сәтте — әйнек жолақ: артқа · мекеме атауы · бөлісу */}
      <ParallaxBar y={px.y} from={VENUE_HERO - 20 + 48 - ins.top - BAR} top={ins.top} title={v.name} onBack={goBack} idPrefix="venue" gap={4} iconSize={24}
        action={{ icon: 'share', label: t('Бөлісу'), onPress: shareIt }} />

      {/* A1: рұқсат парағы */}
      <Sheet open={ask} onClose={() => setAsk(false)}>
        <View style={{ paddingHorizontal: 20, gap: 14, alignItems: 'stretch' }} testID="follow-ask">
          <View style={[s.bellCircle, { backgroundColor: c.greenSoft }]}><Icon name="bell" size={28} color="greenInk" /></View>
          <Text size={22} weight="bold" align="center">{t('Хабарламаға рұқсат')}</Text>
          <Text size={15} color="ink2" align="center">{tt('{0} жаңа ұсыныс шығарса, бірден хабарлаймыз. Рұқсатты кез келген уақытта баптаулардан өшіре аласыз.', [v.name])}</Text>
          <Button title={t('Рұқсат ету')} testID="follow-allow" onPress={() => { setAsk(false); void setFollow(true); }} style={{ height: 53, borderRadius: 16 }} />
          <Button title={t('Бас тарту')} variant="secondary" onPress={() => setAsk(false)} style={{ height: 53, borderRadius: 16, backgroundColor: c.surface }} />
        </View>
      </Sheet>
    </View>
  );
}

function InfoRow({ icon, title, sub, onPress, line = true }: { icon: IconName; title: string; sub?: string; onPress?: () => void; line?: boolean }) {
  const { c } = useTheme();
  const body = (
    <View style={[s.info, line ? { borderBottomWidth: 1, borderBottomColor: c.line } : null]}>
      <Icon name={icon} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={15} weight="semibold">{title}</Text>
        {sub ? <Text size={13} color="ink2">{sub}</Text> : null}
      </View>
      <Icon name="chev" size={20} color="chev" />
    </View>
  );
  return onPress ? <Pressable onPress={onPress} scaleTo={0.99} accessibilityRole="button">{body}</Pressable> : body;
}

const s = StyleSheet.create({
  content: { marginTop: -20, paddingHorizontal: 8, gap: 8 },
  head: { borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, paddingTop: 20, paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  action: { flex: 1, height: 68, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 6 },
  secHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  secHeadIn: { flexDirection: 'row', alignItems: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  card: { borderRadius: 16 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  map: { height: 140, borderRadius: 12, overflow: 'hidden' },
  road: { position: 'absolute', left: 0, right: 0, backgroundColor: '#FFFFFF' },
  roadV: { position: 'absolute', top: 0, bottom: 0, backgroundColor: '#FFFFFF' },
  park: { position: 'absolute', left: 259, top: 7, width: 76, height: 35, borderRadius: 8, backgroundColor: '#CDE6C3' },
  pin: { position: 'absolute', left: 145, top: 35 },
  review: { width: 240, borderRadius: 12, padding: 14, gap: 6 },
  logoWrap: { position: 'absolute', left: 16, top: -32, zIndex: 2 },
  logo: { width: 64, height: 64, borderRadius: 16, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bellCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
});
