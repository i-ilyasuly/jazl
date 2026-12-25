// Мекеме беті — Duet 08 v1-b «қойындылар» (Figma 834:4863 жарық / 834:4960 түнгі). Өлшемдер Figma 393 × k.
// Фото 220 (созылатын параллакс) + артқа / бөлісу (elevated дөңгелек 44). Мазмұн (шегініс 20/16, аралығы 20):
//  • Ақпарат: логотип 52 (бұрыш 13, surface жиегі 3,25) · H2 атауы · «Санат · Қала» Caption ink2; «★ 4,8 (23) · 1,2 км · Ашық 22:00-ге дейін».
//  • 3 әрекет (капсула 36, surface2): Бағыт · Қоңырау · Жазылу (жазылғанда — бренд жұмсақ фоны + бренд түсі).
//  • Қойындылар: «Ұсыныстар · N» · «Туралы» · «Пікірлер · N» (белсендісі — Body strong + 2 px accent сызық; асты 1 px line).
//  • Ұсыныстар: карточка (surface, бұрыш 16, шегініс 12): фото 96 · [«Ең көп алынады»] · атауы + ♥ · «өнім · N дана · N күн» ·
//    H3 баға, сызылған ескі баға, −N% · «бір бірлік · N адам алды»; астында «Пакет екі филиалда да жарамды · Филиалдар ›» (accentSoft).
//  • Төменгі панель (elevated, үсті line): «6 000 ₸-ден» + «3 пакет · −25%-ға дейін» · «Пакет таңдау» (48).
// Figma-да салынбағаны (ұқсастығымен): «Туралы» (сипаттама, кесте, мекенжай + карта, филиалдар, мәселе туралы жазу), «Пікірлер» (рейтинг + тізім).
// Жоғарғы ♥ (мекемені таңдаулыға қосу) — серверде мекеме таңдаулысы жоқ, сондықтан әзірге қойылмады. «Жазылу» — бұрынғы «Хабарла»
// (POST /v1/venues/:slug/follow): бірінші басқанда рұқсат парағы, қайта басса — өшеді.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Platform, Share, StyleSheet, View } from 'react-native';
import Animated, { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, API_BASE } from '@/api';
import { useAuth } from '@/auth/AuthProvider';
import { useAppConfig } from '@/auth/api';
import { useCatalog, useCatalogModel } from '@/catalog/api';
import { useFavorites, useToggleFavorite } from '@/catalog/favorites';
import { almaty, branchOpenStatus, closedText, fmtKm, isOpen, type OfferVM } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import type { SrvBranch } from '@/catalog/types';
import { KIND_LABEL } from '@/home/parts';
import { content, decimal, money, useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Skeleton, useToast } from '@/ui/Feedback';
import { HeartPop } from '@/ui/HeartPop';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { ListGroup, ListRow } from '@/ui/List';
import { BAR, HeroOverlay, ParallaxBar, ParallaxContent, PullArea, useParallax } from '@/ui/Parallax';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/scale';
import { Sheet } from '@/ui/Sheet';
import { Strike } from '@/ui/Strike';
import { Text, TextScale } from '@/ui/Text';
import { VerifiedBadge, isVerified } from '@/ui/Verified';
import { fixed } from '@/theme/tokens';

const CITY: Record<string, string> = { karaganda: 'Қарағанды', astana: 'Астана', almaty: 'Алматы' };
const LOGO_BG = fixed.venueLogoBg; // Figma: логотипі жоқ мекеменің белгісі — бас әріп ақпен, екі тақырыпта да бірдей
type Tab = 'offers' | 'about' | 'reviews';
type Review = { name: string; stars: number; text: string | null; at: string };

function branchHoursText(b: SrvBranch | null, t: (k: string) => string, now = new Date()): { schedule: string | null; closes: string | null; is247: boolean } {
  if (!b) return { schedule: null, closes: null, is247: false };
  const st = branchOpenStatus(b, now);
  const p = almaty(now);
  const hol = (b.holidays ?? []).find((x) => x.from <= p.date && p.date <= x.to);
  if (hol) {
    return { schedule: hol.closed || !hol.open || !hol.close ? t('Бүгін жабық') : `${t('Бүгін')} ${hol.open}–${hol.close}`, closes: st.closes ?? null, is247: false };
  }
  if (b.is247) return { schedule: '24/7', closes: null, is247: true };
  const h = b.hours;
  if (!h) return { schedule: null, closes: null, is247: false };
  if (Array.isArray(h.daily)) return { schedule: `${t('Күн сайын')} ${h.daily[0]}–${h.daily[1]}`, closes: st.closes ?? null, is247: false };
  if (Array.isArray(h.days) && h.days.length === 7) {
    const d = h.days[p.dow];
    const same = h.days.every((x) => x.on && x.open === h.days![0].open && x.close === h.days![0].close);
    return { schedule: same ? `${t('Күн сайын')} ${d.open}–${d.close}` : d.on ? `${t('Бүгін')} ${d.open}–${d.close}` : t('Бүгін жабық'), closes: st.closes ?? null, is247: false };
  }
  return { schedule: null, closes: null, is247: false };
}

export default function VenueScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const S = useScaled(base);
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
    queryFn: async () => (await Promise.all(offers.map((o) => api.get<{ reviews: Review[] }>(`/v1/catalog/reviews?offer=${o.slug}`, { auth: false }))))
      .flatMap((r) => r.reviews).filter((r) => r.text?.trim()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20),
    enabled: offers.length > 0,
  });
  const [tab, setTab] = useState<Tab>('offers');
  const [ask, setAsk] = useState(false);
  const hero = sc(220, k);
  const heroV = useSharedValue(hero);
  const px = useParallax(heroV);
  const following = (follows.data ?? []).includes(slug);

  if (!v) {
    if (cat.isLoading && !cat.data) {
      return (
        <View style={{ flex: 1, backgroundColor: c.dBg }} testID="venue-loading">
          <Skeleton height={hero} radius={0} />
          <View style={{ padding: 16, gap: 12 }}><Skeleton height={52} width="60%" /><Skeleton height={36} /></View>
          <ParallaxBar y={px.y} from={1e6} top={ins.top} title="" onBack={goBack} idPrefix="venue" k={k} />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: c.dBg, justifyContent: 'center', alignItems: 'center', paddingHorizontal: sc(24, k), gap: sc(14, k) }} testID="venue-unavailable">
        <ParallaxBar y={px.y} from={1e6} top={ins.top} title="" onBack={goBack} idPrefix="venue" k={k} />
        <Icon name="info" size={sc(40, k)} color="ink3" />
        <Text type="h2" align="center">{t('Мекеме уақытша қолжетімсіз')}</Text>
        <Text type="body" color="ink2" align="center">{t('Сатып алған пакеттеріңіз «Пакеттерім» бөлімінде қалады.')}</Text>
        <View style={{ alignSelf: 'stretch', maxWidth: sc(240, k), marginTop: sc(4, k) }}>
          <Button title={t('Артқа')} onPress={goBack} testID="venue-unavailable-back" />
        </View>
      </View>
    );
  }
  const branch = vm?.branch ?? v.branches[0] ?? null;
  const open = branch ? isOpen(branch) : null;
  const ht = branchHoursText(branch, t);
  const cover = v.coverUrl ?? offers[0]?.photo ?? null;
  const phone = v.branches.find((b) => b.phone)?.phone ?? null;
  const directions = (b: SrvBranch | null = branch) => {
    if (!b?.lat || !b.lng) return;
    const ll = `${b.lat},${b.lng}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : Platform.OS === 'android' ? `geo:0,0?q=${ll}(${encodeURIComponent(v.name)})` : `https://www.google.com/maps/dir/?api=1&destination=${ll}`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ll}`));
  };
  const call = () => (phone ? void Linking.openURL(`tel:${phone}`) : toast(t('Мекеме телефонын әлі қоспаған'), 'error'));
  const shareIt = () => { void Share.share({ message: `${v.name} · Medeo\n${API_BASE}/v/${slug}` }).catch(() => undefined); };
  const setFollow = async (on: boolean) => {
    try {
      await api.post(`/v1/venues/${encodeURIComponent(slug)}/follow`, { on });
      qc.setQueryData(['follows'], (x: string[] | undefined) => (on ? [...(x ?? []), slug] : (x ?? []).filter((s2) => s2 !== slug)));
      toast(on ? t('Жаңа ұсыныс шықса, хабарлаймыз') : t('Хабарлама өшірілді'));
    } catch { toast(t('Сақталмады. Қайталап көріңіз'), 'error'); }
  };
  const onFollow = () => { if (!requireAuth()) return; if (following) void setFollow(false); else setAsk(true); };
  const support = cfg.data?.support?.telegram;

  // «Ең көп алынады» — ең көп сатылған ұсыныс (мекемеде бірнеше ұсыныс болса ғана)
  const topSlug = offers.length > 1 ? offers.reduce((a, b) => (b.sold > a.sold ? b : a)).slug : null;
  const top = offers.find((o) => o.slug === topSlug && o.sold > 0)?.slug ?? null;
  const from = offers.length ? Math.min(...offers.map((o) => o.price)) : null;
  const maxDisc = offers.length ? Math.max(...offers.map((o) => o.discount)) : 0;
  // «Пакет таңдау»: бір ұсыныс болса — соның беті; бірнеше болса — ең көп алынатыны (не біріншісі)
  const pick = () => { const o = offers.find((x) => x.slug === top) ?? offers[0]; if (o) router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } }); };
  const padB = Math.max(ins.bottom, sc(30, k));
  const barH = 1 + sc(12 + 48, k) + padB;

  const meta = [vm?.km != null ? fmtKm(vm.km) : null].filter(Boolean) as string[];
  const tabs: [Tab, string][] = [
    ['offers', `${t('Ұсыныстар')} · ${offers.length}`],
    ['about', t('Туралы')],
    ['reviews', v.reviewsCount ? `${t('Пікірлер')} · ${v.reviewsCount}` : t('Пікірлер')],
  ];
  const actions: [IconName, string, () => void, string, boolean][] = [
    ['pinLine', t('Бағыт'), () => directions(), 'venue-dir', false],
    ['phone', t('Қоңырау|ctx:venue'), call, 'venue-call', false],
    // Жазылғанда: бренд жұмсақ фоны + бренд түсі + «Қосулы» (капсулаға сыяды; экран оқу құралы «Жазылу, таңдалған» дейді)
    ['bell', following ? t('Қосулы') : t('Жазылу|ctx:follow'), onFollow, 'venue-follow', following],
  ];

  return (
    <TextScale.Provider value={k}>
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="venue">
      <PullArea px={px}>
      <Animated.ScrollView onScroll={px.onScroll} {...px.touch} scrollEventThrottle={16} overScrollMode="never" contentContainerStyle={{ paddingBottom: barH + sc(20, k) }} showsVerticalScrollIndicator={false}>
        <ParallaxContent style={px.contentStyle}>
        <Animated.View style={[{ height: hero, backgroundColor: c[photoBg[v.kind]] }, px.heroStyle]}>
          {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
          <HeroOverlay top={ins.top} shadeStyle={px.shadeStyle} />
        </Animated.View>
        <View style={S.content}>
          {/* Ақпарат */}
          <View style={S.info}>
            <View style={S.nameRow}>
              <View style={[S.logo, { backgroundColor: LOGO_BG, borderColor: c.dSurface }]}>
                {v.logoUrl ? <Image source={{ uri: v.logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  : <Text exact size={24} weight="bold" tracking={-2.5} style={{ color: fixed.white }}>{v.name.charAt(0)}</Text>}
              </View>
              <View style={{ flex: 1, gap: sc(2, k) }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(6, k) }}>
                  <Text type="h2" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>{v.name}</Text>
                  {isVerified(v.rating) ? <VerifiedBadge size={sc(18, k)} testID="venue-verified" /> : null}
                </View>
                <Text type="caption" color="ink2" numberOfLines={1}>{`${t(KIND_LABEL[v.kind])} · ${t(CITY[v.city] ?? v.city)}`}</Text>
              </View>
            </View>
            <View style={S.meta} testID="venue-meta">
              {v.rating ? <Text type="bodyStrong">{`★ ${decimal(v.rating)}`}</Text> : null}
              {v.rating || meta.length ? <Text type="caption" color="ink2">{[v.rating ? `(${v.reviewsCount})` : null, ...meta].filter(Boolean).join(' · ') + (open != null ? ' ·' : '')}</Text> : null}
              {open != null ? <Text type="caption" color={open ? 'success' : 'dDanger'}>{open ? t('Ашық') : (closedText(branch!, lang) ?? t('Жабық'))}</Text> : null}
              {open && ht.is247 ? <Text type="caption" color="ink2">24/7</Text> : open && ht.closes ? <Text type="caption" color="ink2">{tt('{0}-ге дейін', [ht.closes])}</Text> : null}
            </View>
          </View>

          {/* Әрекеттер */}
          <View style={S.actions}>
            {actions.map(([icon, label, fn, id, on]) => (
              <Pressable key={id} testID={id} accessibilityRole="button" accessibilityLabel={id === 'venue-follow' ? t('Жазылу|ctx:follow') : label} accessibilityState={id === 'venue-follow' ? { selected: on } : undefined} onPress={fn} scaleTo={0.96}
                style={[S.action, { backgroundColor: on ? c.accent : c.dSurface }]}>
                <Icon name={icon} size={sc(18, k)} color={on ? 'dOnAccent' : 'ink'} strokePx={1.5} />
                <Text type="caption" color={on ? 'dOnAccent' : 'ink'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ flexShrink: 1 }}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Қойындылар */}
          <View>
            <View style={[S.tabs, { borderBottomColor: c.line }]} accessibilityRole="tablist">
              {tabs.map(([key, label]) => {
                const on = tab === key;
                return (
                  <Pressable key={key} testID={`venue-tab-${key}`} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(key)} feedback="selection"
                    style={[S.tab, on ? { borderBottomWidth: 2, borderBottomColor: c.accent } : null]}>
                    <Text type={on ? 'bodyStrong' : 'body'} color={on ? 'ink' : 'ink2'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {tab === 'offers' ? (
            <>
              {offers.map((o) => <VenueOffer key={o.slug} o={o} top={o.slug === top} totalBranches={v.branches.length} />)}
              {v.branches.length > 1 && offers.every((o) => !o.branches?.length || o.branches.length >= v.branches.length) ? (
                <Pressable testID="venue-branches" onPress={() => setTab('about')} accessibilityRole="button" scaleTo={0.98} style={[S.note, { backgroundColor: c.dSurface }]}>
                  <Text type="caption" style={{ flex: 1 }}>{v.branches.length === 2 ? t('Пакет екі филиалда да жарамды') : tt('Пакет барлық {0} филиалда жарамды', [v.branches.length])}</Text>
                  <Text type="caption" color="accentInk">{`${t('Филиалдар')} ›`}</Text>
                </Pressable>
              ) : null}
            </>
          ) : tab === 'about' ? (
            <View style={{ gap: sc(20, k) }} testID="venue-about">
              {/* Мекеменің «Біз туралы» мәтіні: ағылшынша режимде ағылшыншасы (бар болса), әйтпесе қазақшасы */}
              {v.about?.trim() ? <Text type="body" color="ink2">{content(lang, v.about, v.aboutRu, v.aboutEn)}</Text> : null}
              <ListGroup>
                {ht.schedule ? <ListRow icon="gClock" title={t('Жұмыс кестесі')} subtitle={ht.schedule} /> : null}
                {phone ? <ListRow icon="gPhone" title={phone} subtitle={t('Қоңырау')} onPress={call} /> : null}
                {support ? <ListRow icon="gChat" title={t('Мәселе туралы жазу')} onPress={() => void Linking.openURL(/^(https?:|tg:)\/\//i.test(support) ? support : `https://t.me/${support.replace(/^@/, '')}`)} /> : null}
              </ListGroup>
              <ListGroup title={v.branches.length > 1 ? tt('Барлық филиалдар · {0}', [v.branches.length]).toUpperCase() : t('Мекенжай').toUpperCase()}>
                {v.branches.map((b) => (
                  <ListRow key={b.id} testID={`venue-branch-${b.id}`} icon="gPin" title={b.address} subtitle={b.id === branch?.id && vm?.km != null ? fmtKm(vm.km) : undefined} onPress={b.lat ? () => directions(b) : undefined} />
                ))}
              </ListGroup>
              {branch?.lat ? (
                <Pressable testID="venue-map" accessibilityLabel={t('Картада көрсету')} onPress={() => directions()} scaleTo={0.99} style={[S.map, { backgroundColor: fixed.miniMapBg }]}>
                  <View style={[S.road, { top: '35%', height: 7 }]} /><View style={[S.road, { top: '70%', height: 6 }]} />
                  <View style={[S.roadV, { left: '30%', width: 17 }]} /><View style={[S.roadV, { left: '68%', width: 14 }]} />
                  <View style={S.pin}><Icon name="pin" size={sc(36, k)} color="orange" /></View>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: sc(12, k) }} testID="venue-reviews">
              {v.rating ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(12, k) }}>
                  <Text type="h1">{decimal(v.rating)}</Text>
                  <View style={{ gap: sc(2, k) }}>
                    <StarRow value={v.rating} size={sc(16, k)} />
                    <Text type="caption" color="ink2">{tt('{0} бағалау', [v.reviewsCount])}</Text>
                  </View>
                </View>
              ) : null}
              {reviews.data?.length ? reviews.data.map((r, i) => (
                <View key={i} style={[S.review, { backgroundColor: c.dSurface }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k) }}>
                    <Text type="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{r.name}</Text>
                    <StarRow value={r.stars} size={sc(12, k)} />
                  </View>
                  <Text type="body">{r.text}</Text>
                </View>
              )) : <Text type="body" color="ink2">{t('Әлі пікір жоқ')}</Text>}
            </View>
          )}
        </View>
        </ParallaxContent>
      </Animated.ScrollView>
      </PullArea>

      {/* Жоғарғы жолақ: атау фото астына кіргенде — әйнек жолақ «артқа · атауы · бөлісу» */}
      <ParallaxBar y={px.y} from={hero + sc(20 + 30, k) - ins.top - BAR} top={ins.top} title={v.name} onBack={goBack} idPrefix="venue" k={k} iconSize={24}
        actions={[{ icon: 'share', label: t('Бөлісу'), onPress: shareIt, testID: 'venue-share' }]} />

      {/* Төменгі панель */}
      {from != null ? (
        <View style={[S.bottom, { backgroundColor: c.sheet, borderTopColor: c.line, paddingBottom: padB }]} testID="venue-bottom">
          <View style={{ flex: 1 }}>
            <Text type="bodyStrong" numberOfLines={1}>{tt('{0}-ден', [money(from)])}</Text>
            <Text type="micro" color="ink2" numberOfLines={1}>{maxDisc > 0 ? tt('{0} пакет · −{1}%-ға дейін', [offers.length, maxDisc]) : tt('{0} пакет', [offers.length])}</Text>
          </View>
          <Button title={t('Пакет таңдау')} width="auto" size="m" onPress={pick} testID="venue-pick" />
        </View>
      ) : null}

      {/* Жазылу: рұқсат парағы */}
      <Sheet open={ask} onClose={() => setAsk(false)}>
        <View style={{ gap: sc(12, k), alignItems: 'center' }} testID="follow-ask">
          <View style={[S.bell, { backgroundColor: c.accentSoft }]}><Icon name="bell" size={sc(28, k)} color="accent" /></View>
          <Text type="h2" align="center">{t('Хабарламаға рұқсат')}</Text>
          <Text type="body" color="ink2" align="center">{tt('{0} жаңа ұсыныс шығарса, бірден хабарлаймыз. Рұқсатты кез келген уақытта баптаулардан өшіре аласыз.', [v.name])}</Text>
          <View style={{ alignSelf: 'stretch', gap: sc(4, k), marginTop: sc(4, k) }}>
            <Button title={t('Рұқсат ету')} testID="follow-allow" onPress={() => { setAsk(false); void setFollow(true); }} />
            <Button title={t('Бас тарту')} variant="ghost" onPress={() => setAsk(false)} />
          </View>
        </View>
      </Sheet>
    </View>
    </TextScale.Provider>
  );
}

/** Ұсыныс карточкасы (Figma «Ұсыныс · Тойымды»): surface, бұрыш 16, шегініс 12, аралығы 14; фото 96 (бұрыш 12); мәтін бағаны аралығы 4 */
function VenueOffer({ o, top, totalBranches }: { o: OfferVM; top: boolean; totalBranches: number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const S = useScaled(base);
  const favs = useFavorites();
  const toggle = useToggleFavorite();
  const fav = favs.has(o.slug);
  const brLim = o.branches?.length && totalBranches > 1 && o.branches.length < totalBranches ? o.branches.length : null;
  return (
    <Pressable testID={`venue-offer-${o.slug}`} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} scaleTo={0.98} accessibilityRole="button"
      accessibilityLabel={`${o.name}, ${money(o.price)}`} style={[S.card, { backgroundColor: c.dSurface }]}>
      <View style={[S.photo, { backgroundColor: c[photoBg[o.kind]] }]}>
        {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={o.slug} /> : null}
      </View>
      <View style={{ flex: 1, gap: sc(4, k) }}>
        {top ? <View style={[S.pill, { backgroundColor: c.accentSoft }]}><Text type="micro" color="accentInk">{t('Ең көп алынады')}</Text></View> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: sc(8, k) }}>
          <Text type="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{o.name}</Text>
          <Pressable testID={`fav-${o.slug}`} accessibilityRole="button" accessibilityState={{ selected: fav }} accessibilityLabel={fav ? t('Таңдаулылардан алып тастау') : t('Таңдаулыларға қосу')}
            feedback="selection" hitSlop={12} onPress={() => toggle(o.slug, !fav)}>
            <HeartPop on={fav} size={sc(20, k)} offColor="ink" offOpacity={0.6} />
          </Pressable>
        </View>
        <Text type="caption" color="ink2" numberOfLines={1}>{[o.base, o.qty, tt('{0} күн', [o.validDays])].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k) }}>
          <Text type="h3">{money(o.price)}</Text>
          {o.oldPrice > o.price ? <View><Strike type="caption">{money(o.oldPrice)}</Strike></View> : null}
          {o.discount > 0 ? <View style={[S.pill, { alignSelf: 'center', backgroundColor: c.successSoft }]}><Text type="micro" color="success">{`−${o.discount}%`}</Text></View> : null}
        </View>
        <Text type="micro" color="ink3" numberOfLines={1}>{[`${money(o.unitPrice)} / ${o.unitWord}`, o.sold > 0 ? tt('{0} адам алды', [o.sold]) : null, brLim ? (brLim === 1 ? t('Тек 1 филиалда') : tt('{0} филиалда', [brLim])) : null].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

function StarRow({ value, size }: { value: number; size: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name={n <= Math.round(value) ? 'starFill' : 'starLine'} size={size} color={n <= Math.round(value) ? 'warning' : 'line'} />)}
    </View>
  );
}

const base = StyleSheet.create({
  content: { paddingTop: 20, paddingHorizontal: 16, gap: 20 },
  info: { gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 52, height: 52, borderRadius: 13, borderWidth: 3.25, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, height: 36, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingLeft: 12, paddingRight: 14 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4 },
  card: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 16, padding: 12, gap: 14 },
  photo: { width: 96, height: 96, borderRadius: 12, overflow: 'hidden' },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 8 },
  note: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 10 },
  map: { height: 140, borderRadius: 16, overflow: 'hidden' },
  road: { position: 'absolute', left: 0, right: 0, backgroundColor: fixed.white },
  roadV: { position: 'absolute', top: 0, bottom: 0, backgroundColor: fixed.white },
  pin: { position: 'absolute', left: '45%', top: '28%' },
  review: { borderRadius: 16, padding: 14, gap: 6 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1 },
  bell: { width: 64, height: 64, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
