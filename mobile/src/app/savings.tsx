// Duet 2 · 15 «Үнем» (Figma 27-блок, 883:14798 жарық / 883:15103 түнгі, v1-a 15.12). Бәрі бет масштабымен k (Figma 393 енге салынған).
// Бет ақ (dBg); навигация — ‹ / «Үнем» (Duet/H3) / ↗ бөлісу (44 дөңгелек, dSurface, «↗» Body strong). Мазмұн навигациядан 16 төмен, аралық 12.
// Блоктар — dSurface, бұрыш 24, шегініс 16:
//  1) «Қарашада үнемдедіңіз» (Body ink2), сома Duet/Display + өткен аймен айырма (successSoft таблетка, Caption success);
//     «Пакетсіз … төлер едіңіз, … төледіңіз» (Caption ink2); салыстыру жолағы 10 (бұрыш 5): төлегені — accent, үнемі — success 45%;
//     аңыз (нүкте 8 + Caption ink2, аралық 16).
//  2) «Соңғы 6 ай» + «барлығы …»; бағандар (аралық 10, бұрыш 8, ең биігі 120): өткен айлар accentSoft, ағымдағысы accent,
//     үстінде мәні (Micro accentInk, «8,4 мың»); ай атауы Caption ink3 (ағымдағысы ink).
//  3) «Санаттар бойынша»: үлес жолағы 12 (аралық 3, бұрыш 6; accent 100% / 55% / 28%), жолдар — нүкте 10, атауы Body, пайыз Caption ink3, сома Body strong.
//  4) Көрсеткіштер: үш баған (арасында 1 px line), сан Duet/H2 (үнемі — success), атауы Caption ink2.
//  5) «Ең тиімді пакеттеріңіз»: фото 40 (бұрыш 10), «Латте · Coffee Lab» Body strong, «5 рет» Caption ink2, оң жақта +үнем Body strong success.
//  6) «Medeo-мен барлығы …» — accentSoft, бұрыш 24, шегініс 14/16, мәтін accentInk; «Есеп ›» → Сатып алу тарихы.
// Бос күй (үнем жоқ) — бұрынғыдай (17-E1): теңге суреті, «Әзірге үнем жоқ», «Ұсыныстарды көру».
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useAuth } from '@/auth/AuthProvider';
import { nameOf } from '@/catalog/model';
import { photoBg } from '@/catalog/OfferCard';
import { decimal, money, useT } from '@/i18n';
import { cap, monthIn, monthShort } from '@/packs/time';
import { useSavings, type Savings } from '@/profile/api';
import { BigButton, Card, Page, st } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, roles, type ColorName } from '@/theme/tokens';
import { Button } from '@/ui/primitives/Button';
import { Skeleton } from '@/ui/feedback/Feedback';
import { Pressable } from '@/ui/primitives/Pressable';
import { RollNumber } from '@/ui/motion/RollNumber';
import { sc, usePageScale } from '@/ui/layout/scale';
import { ErrorBlock } from '@/ui/feedback/States';
import { Sway } from '@/ui/motion/Sway';
import { Text } from '@/ui/primitives/Text';

const COIN = require('../../assets/tiles/b_coins.webp');
type Kind = 'food' | 'coffee' | 'hair';
const KIND: Record<Kind, string> = { food: 'Тағам', coffee: 'Кофе', hair: 'Шаштараз' };
// Figma «Үлес»: орны бойынша accent мөлдірлігі (1-ші — толық, 2-ші — 55%, 3-ші — 28%)
const SHARE_OPACITY = [1, 0.55, 0.28];
const BAR_MAX = 120;

/** «8,4 мың» / «8,4 тыс.» — бағанның үстіндегі қысқа сан. Бағаннан сәл кең, сондықтан жазуы екі жаққа шығып тұрады (әйтпесе «5,2 м…» болып кесілетін) */
function short(n: number, t: (s: string) => string) {
  if (n < 1000) return money(n);
  const v = Math.round(n / 100) / 10;
  return `${decimal(v)} ${t('мың')}`;
}

export default function SavingsScreen() {
  const { t, tt, lang } = useT();
  const { status, requireAuth } = useAuth();
  const q = useSavings();
  const d = q.data;
  if (status !== 'signedIn') {
    return (
      <Page title={t('Үнем')} top={16} gap={12} testID="savings-guest">
        <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
          <Text type="h2" align="center">{t('Көру үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} onPress={() => requireAuth('/savings')} />
        </View>
      </Page>
    );
  }
  const empty = d && d.months.every((m) => m.total === 0);
  const share = () => {
    if (!d) return;
    const m = Number(d.current.month.slice(5, 7)) - 1;
    void Share.share({ message: tt('{0} Medeo-мен {1} үнемдедім', [monthIn(m, lang), money(d.current.total)]) }).catch(() => undefined);
  };
  return (
    <Page title={t('Үнем')} top={16} gap={12} testID="savings-page"
      right={d && !empty ? <ShareCircle onPress={share} /> : undefined}
      bottom={empty ? <BigButton title={t('Ұсыныстарды көру')} onPress={() => router.navigate('/')} /> : undefined}>
      {q.isLoading && !d ? <><Skeleton height={190} radius={24} /><Skeleton height={232} radius={24} /></>
        : q.isError && !d ? <ErrorBlock onRetry={() => void q.refetch()} />
          : empty ? <EmptySavings /> : d ? <Body d={d} /> : null}
    </Page>
  );
}

/** Figma «Бөлісу» (883:14807): 44 дөңгелек, dSurface, ішінде «↗» (Body strong) */
function ShareCircle({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const d = sc(44, k);
  return (
    <Pressable testID="savings-share" accessibilityRole="button" accessibilityLabel={t('Бөлісу')} onPress={onPress} hitSlop={6} scaleTo={0.92}
      style={[st.center, { width: d, height: d, borderRadius: 999, backgroundColor: c.dSurface }]}>
      <Text type="bodyStrong">↗</Text>
    </Pressable>
  );
}

function EmptySavings() {
  const { t } = useT();
  const k = usePageScale();
  return (
    <View style={{ alignItems: 'center', gap: sc(10, k), paddingTop: sc(110, k), paddingHorizontal: sc(24, k) }} testID="savings-empty">
      <Sway><Image source={COIN} style={{ width: sc(150, k), height: sc(150, k) }} contentFit="contain" /></Sway>
      <Text type="h2" align="center">{t('Әзірге үнем жоқ')}</Text>
      <Text type="body" color="ink2" align="center">{t('Алғашқы пакетті сатып алып, пайдаланыңыз — үнем осында көрінеді.')}</Text>
    </View>
  );
}

function Body({ d }: { d: Savings }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const cur = d.current;
  const m = Number(cur.month.slice(5, 7)) - 1;
  const max = Math.max(1, ...d.months.map((x) => x.total));
  const sum6 = d.months.reduce((a, x) => a + x.total, 0);
  const kinds = (Object.keys(KIND) as Kind[]).filter((x) => cur.byKind[x] > 0).sort((a, b) => cur.byKind[b] - cur.byKind[a]);
  const kindSum = kinds.reduce((a, x) => a + cur.byKind[x], 0);
  const full = cur.full ?? 0;
  const paid = cur.paid ?? 0;
  const top = (d.byOffer ?? []).slice(0, 3);
  const lattes = d.lattePrice ? Math.floor((d.allTime ?? 0) / d.lattePrice) : 0;
  const card = { padding: z(16) };
  return (
    <>
      <Card style={[card, { gap: z(6) }]}>
        <Text type="body" color="ink2">{tt('{0} үнемдедіңіз', [monthIn(m, lang)])}</Text>
        <View style={[s.row, { gap: z(10) }]}>
          <RollNumber money from0 value={cur.total} testID="savings-total"
            textStyle={{ fontFamily: fonts.bold, fontSize: z(roles.display.size), lineHeight: z(roles.display.lineHeight), letterSpacing: Math.round(z(roles.display.size) * roles.display.tracking) / 100, color: c.ink }} />
          {cur.deltaPrev ? (
            <View style={{ paddingHorizontal: z(10), paddingVertical: z(5), borderRadius: 999, backgroundColor: cur.deltaPrev > 0 ? c.successSoft : c.surface2 }}>
              <Text type="caption" color={cur.deltaPrev > 0 ? 'success' : 'ink2'}>{`${cur.deltaPrev > 0 ? '+' : '−'}${money(Math.abs(cur.deltaPrev))}`}</Text>
            </View>
          ) : null}
        </View>
        {full > 0 ? (
          <>
            <Text type="caption" color="ink2">{tt('Пакетсіз {0} төлер едіңіз, {1} төледіңіз', [money(full), money(paid)])}</Text>
            <View style={{ flexDirection: 'row', height: z(10), borderRadius: z(5), overflow: 'hidden' }} accessibilityElementsHidden>
              <View style={{ flex: paid, backgroundColor: c.accent }} />
              <View style={{ flex: Math.max(0, full - paid), backgroundColor: c.success, opacity: 0.45 }} />
            </View>
            <View style={{ flexDirection: 'row', gap: z(16) }}>
              <Legend color="accent" label={t('Төледіңіз')} />
              <Legend color="success" faded label={t('Үнем')} />
            </View>
          </>
        ) : null}
      </Card>

      <Card style={[card, { gap: z(12) }]}>
        <View style={s.between}>
          <Text type="bodyStrong">{t('Соңғы 6 ай')}</Text>
          <Text type="caption" color="ink2">{tt('барлығы {0}', [money(sum6)])}</Text>
        </View>
        <View style={[s.bars, { gap: z(10) }]} accessibilityElementsHidden>
          {d.months.map((x, i) => {
            const last = i === d.months.length - 1;
            const mi = Number(x.month.slice(5, 7)) - 1;
            return (
              <View key={x.month} style={{ flex: 1, alignItems: 'center', gap: z(6) }}>
                {last && x.total ? <View style={{ width: z(76), alignItems: 'center' }}><Text type="micro" color="accentInk" numberOfLines={1}>{short(x.total, t)}</Text></View> : null}
                <GrowBar h={z(Math.max(4, Math.round((x.total / max) * BAR_MAX)))} i={i} color={last ? c.accent : c.accentSoft} r={z(8)} />
                <Text type="caption" color={last ? 'ink' : 'ink3'}>{cap(monthShort(mi, lang).toLowerCase())}</Text>
              </View>
            );
          })}
        </View>
      </Card>

      {kinds.length ? (
        <Card style={[card, { gap: z(12) }]}>
          <Text type="bodyStrong">{t('Санаттар бойынша')}</Text>
          <View style={{ flexDirection: 'row', gap: z(3), height: z(12) }} accessibilityElementsHidden>
            {kinds.map((x, i) => <View key={x} style={{ flex: cur.byKind[x], borderRadius: z(6), backgroundColor: c.accent, opacity: SHARE_OPACITY[i] }} />)}
          </View>
          {kinds.map((x, i) => (
            <View key={x} style={[s.row, { gap: z(8) }]}>
              <View style={{ width: z(10), height: z(10), borderRadius: 999, backgroundColor: c.accent, opacity: SHARE_OPACITY[i] }} />
              <Text type="body" style={{ flex: 1 }} numberOfLines={1}>{t(KIND[x])}</Text>
              <Text type="caption" color="ink3">{`${Math.round((cur.byKind[x] / kindSum) * 100)}%`}</Text>
              <Text type="bodyStrong">{money(cur.byKind[x])}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ flexDirection: 'row', paddingVertical: z(14) }}>
        <Stat n={String(cur.units)} label={t('бірлік алдыңыз')} />
        <Stat n={String(cur.activePacks)} label={t('белсенді пакет')} />
        <Stat n={money(cur.avgPerUnit)} label={t('бір бірліктен')} green last />
      </Card>

      {top.length ? (
        <Card style={[card, { gap: z(12) }]}>
          <Text type="bodyStrong">{t('Ең тиімді пакеттеріңіз')}</Text>
          {top.map((x) => (
            <Pressable key={x.slug} onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: x.slug } })} accessibilityRole="button" style={[s.row, { gap: z(12) }]}>
              <View style={{ width: z(40), height: z(40), borderRadius: z(10), overflow: 'hidden', backgroundColor: c[photoBg[x.kind]] }}>
                {x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              </View>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text type="bodyStrong" numberOfLines={1}>{x.venue ? `${nameOf(x, lang)} · ${x.venue}` : nameOf(x, lang)}</Text>
                <Text type="caption" color="ink2">{tt('{0} рет', [x.units])}</Text>
              </View>
              <Text type="bodyStrong" color="success">{`+${money(x.saving)}`}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {d.allTime ? (
        <Pressable onPress={() => router.push('/purchases')} accessibilityRole="button" testID="savings-total-all"
          style={[s.row, { gap: z(12), paddingHorizontal: z(16), paddingVertical: z(14), borderRadius: z(24), backgroundColor: c.dSurface }]}>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="bodyStrong" color="accentInk">{tt('Medeo-мен барлығы {0}', [money(d.allTime)])}</Text>
            {lattes >= 1 ? <Text type="caption" color="accentInk">{tt('Бұл шамамен {0} латте', [lattes])}</Text> : null}
          </View>
          <Text type="caption" color="accentInk">{`${t('Есеп')} ›`}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

function Legend({ color, label, faded }: { color: ColorName; label: string; faded?: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={[s.row, { gap: sc(6, k) }]}>
      <View style={{ width: sc(8, k), height: sc(8, k), borderRadius: 999, backgroundColor: c[color], opacity: faded ? 0.45 : 1 }} />
      <Text type="caption" color="ink2">{label}</Text>
    </View>
  );
}

function Stat({ n, label, green, last }: { n: string; label: string; green?: boolean; last?: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: sc(2, k), borderRightWidth: last ? 0 : 1, borderRightColor: c.line }}>
      <Text type="h2" color={green ? 'success' : 'ink'} numberOfLines={1} adjustsFontSizeToFit>{n}</Text>
      <Text type="caption" color="ink2" numberOfLines={1}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
});

// Баған (анимация №9, Патша 2026-12-01): ашылғанда төменнен кезекпен өседі (0 → биіктігі, 70 мс аралықпен), UI-ағында.
function GrowBar({ h, i, color, r }: { h: number; i: number; color: string; r: number }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? h : 0);
  useEffect(() => { v.set(reduce ? h : withDelay(120 + i * 70, withTiming(h, { duration: 600, easing: Easing.out(Easing.cubic) }))); }, [h, i, reduce, v]);
  const a = useAnimatedStyle(() => ({ height: v.get() }));
  return <Animated.View style={[{ width: '100%', borderRadius: r, backgroundColor: color }, a]} />;
}
