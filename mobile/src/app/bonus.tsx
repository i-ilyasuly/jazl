// Duet 2 · 15 «Medeo бонусы» (Figma 27-блок, 883:14907 жарық / 883:15212 түнгі; «Толығырақ» парағы 883:14987 / 883:15292, v1-a 15.12).
// Бәрі бет масштабымен k (Figma 393 енге салынған). Бет ақ (dBg); навигация — ‹ / «Medeo бонусы» (Duet/H3) / сағат (44 дөңгелек) → Сатып алу тарихы.
// Мазмұн навигациядан 16 төмен, аралық 12:
//  1) Әмиян: градиент walletFrom → walletTo (151.66°, 0 → 71.4%), бұрыш 24, шегініс 20, аралық 6; «Қолжетімді бонус» (Body),
//     сома Duet/Display, екі таблетка (ақ 18%, Caption): «2 мекемеде», «келесі сатып алуда шегеріледі». Мәтін түсі — dOnAccent.
//  2) Ең жақын күйетін бонус (Figma-да 76 күн қалса да көрінеді — әрқашан): warningSoft, бұрыш 16, шегініс 14/12; 36 дөңгелек (elevated) ішінде сағат (warning);
//     «1 600 ₸ 28 ақпанда күйеді» (Body strong) + «Coffee Lab · 12 күн қалды» (Caption ink2); оң жақта «Жұмсау» (Body strong accentInk) → мекеме беті.
//  3) «Мекемелер бойынша» (dSurface, бұрыш 24, шегініс 16, аралық 14): фото 40 (бұрыш 10), мекеме (Body strong), «28.02 дейін · тек осы мекемеде»
//     (Caption ink2), сома (Body strong); астында мерзім жолағы 4 (line фонда accent — қалған уақыт үлесі), сол жақтан 52 шегініс.
//     Толық жұмсалғаны — 50% мөлдір, «толық жұмсалды», «0 ₸».
//  4) «Бонус қалай түседі» + «Толығырақ» (Caption accentInk): үш қадам (28 дөңгелек; 1–2 accentSoft/accentInk, 3 — accent/dOnAccent).
//  «Толығырақ» → төменгі парақ: уақыт сызығы (дөңгелек 28, арасында 2 px accentSoft), «Мысал» (dSurface, бұрыш 16), ескерту (accentSoft), «Түсінікті».
// Бос күй (17-E2): теңге суреті + «Әзірге бонус жоқ».
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { MON_EN, MONTH_IN_KK, MONTHS_RU } from '@/catalog/dict';
import { byLang, money, useT, type Lang } from '@/i18n';
import { withFeature } from '@/lib/features';
import { ddmm, useNow } from '@/packs/time';
import { useBonus, type Bonus, type BonusItem } from '@/profile/api';
import { BigButton, Card, NavCircle, Page, st } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fixed, fonts, roles } from '@/theme/tokens';
import { Button } from '@/ui/primitives/Button';
import { Skeleton } from '@/ui/feedback/Feedback';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { RollNumber } from '@/ui/motion/RollNumber';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { ErrorBlock } from '@/ui/feedback/States';
import { Sway } from '@/ui/motion/Sway';
import { Text } from '@/ui/primitives/Text';

const COIN = require('../../assets/tiles/b_coins.webp');
const DAY = 86_400_000;

/** «28 ақпанда» / «28 февраля» */
/** «25 желтоқсанда» / «25 декабря» / «on Dec 25» — «{0} {1} күйеді» үлгісі үшін */
const onDay = (d: Date, lang: Lang) => byLang(lang, { kk: `${d.getDate()} ${MONTH_IN_KK[d.getMonth()].toLowerCase()}`, ru: `${d.getDate()} ${MONTHS_RU[d.getMonth()]}`, en: `on ${MON_EN[d.getMonth()]} ${d.getDate()}` });
const live = (x: BonusItem) => !x.expired && x.left > 0;

export default withFeature('bonus', BonusScreen);

function BonusScreen() {
  const { t } = useT();
  const { status, requireAuth } = useAuth();
  const q = useBonus();
  const d = q.data;
  const [how, setHow] = useState(false);
  if (status !== 'signedIn') {
    return (
      <Page title={t('Medeo бонусы')} top={16} gap={12} testID="bonus-guest">
        <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
          <Text type="h2" align="center">{t('Көру үшін кіріңіз')}</Text>
          <Button title={t('Кіру')} onPress={() => requireAuth('/bonus')} />
        </View>
      </Page>
    );
  }
  const empty = d && d.balance === 0 && !d.items.some((x) => x.left === 0);
  return (
    <Page title={t('Medeo бонусы')} top={16} gap={12} testID="bonus-page"
      right={<NavCircle icon="gClock" size={20} label={t('Сатып алу тарихы')} testID="bonus-history" onPress={() => router.push('/purchases')} />}>
      {q.isLoading && !d ? <><Skeleton height={150} radius={24} /><Skeleton height={220} radius={24} /></>
        : q.isError && !d ? <ErrorBlock onRetry={() => void q.refetch()} />
          : empty ? <><EmptyBonus /><HowCard onMore={() => setHow(true)} /></>
            : d ? <Body d={d} onMore={() => setHow(true)} /> : null}
      <HowSheet open={how} onClose={() => setHow(false)} />
    </Page>
  );
}

function EmptyBonus() {
  const { t } = useT();
  const k = usePageScale();
  return (
    <View style={{ alignItems: 'center', gap: sc(10, k), paddingTop: sc(48, k), paddingBottom: sc(24, k), paddingHorizontal: sc(24, k) }} testID="bonus-empty">
      <Sway><Image source={COIN} style={{ width: sc(150, k), height: sc(150, k) }} contentFit="contain" /></Sway>
      <Text type="h2" align="center">{t('Әзірге бонус жоқ')}</Text>
      <Text type="body" color="ink2" align="center">{t('Бұл жақсы белгі — бірліктеріңіз күймей жатыр.')}</Text>
    </View>
  );
}

function Body({ d, onMore }: { d: Bonus; onMore: () => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const now = useNow();
  const items = d.items.filter((x) => !x.expired || x.left === 0).slice(0, 30);
  const liveItems = items.filter(live);
  const venues = new Set(liveItems.map((x) => x.venueSlug ?? x.venue ?? x.onlyAt ?? x.id)).size;
  const soon = [...liveItems].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0];
  const soonLeft = soon ? new Date(soon.expiresAt).getTime() - now : Infinity;
  const ink = fixed.walletInk;
  return (
    <>
      <LinearGradient colors={[c.walletFrom, c.walletTo]} locations={[0, 0.714]} start={{ x: 0.26, y: 0.06 }} end={{ x: 0.74, y: 0.94 }}
        style={{ borderRadius: z(24), padding: z(20), gap: z(6) }} testID="bonus-wallet">
        <Text type="body" style={{ color: ink }}>{t('Қолжетімді бонус')}</Text>
        <RollNumber money from0 value={d.balance} testID="bonus-balance"
          textStyle={{ fontFamily: fonts.bold, fontSize: z(roles.display.size), lineHeight: z(roles.display.lineHeight), letterSpacing: Math.round(z(roles.display.size) * roles.display.tracking) / 100, color: ink }} />
        {d.balance > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(8) }}>
            {venues ? <Chip text={tt('{0} мекемеде', [venues])} /> : null}
            <Chip text={t('келесі сатып алуда шегеріледі')} />
          </View>
        ) : null}
      </LinearGradient>

      {soon ? (
        <View style={[s.row, { backgroundColor: c.warningSoft, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12), gap: z(12) }]} testID="bonus-soon">
          <View style={[st.center, { width: z(36), height: z(36), borderRadius: 999, backgroundColor: c.elevated }]}>
            <Icon name="gClock" size={z(20)} color="warning" />
          </View>
          <View style={{ flex: 1, gap: z(2) }}>
            <Text type="bodyStrong">{tt('{0} {1} күйеді', [money(soon.left), onDay(new Date(soon.expiresAt), lang)])}</Text>
            <Text type="caption" color="ink2" numberOfLines={1}>{`${soon.venue ?? soon.onlyAt ?? 'Medeo'} · ${tt('{0} күн қалды', [Math.max(1, Math.ceil(soonLeft / DAY))])}`}</Text>
          </View>
          {soon.venueSlug ? (
            <Pressable testID="bonus-spend" accessibilityRole="button" hitSlop={8} scaleTo={0.94}
              onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: soon.venueSlug as string } })}>
              <Text type="bodyStrong" color="accentInk">{`${t('Жұмсау')} ›`}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {items.length ? (
        <Card style={{ padding: z(16), gap: z(14) }}>
          <Text type="bodyStrong">{t('Мекемелер бойынша')}</Text>
          {items.map((x) => <Row key={x.id} x={x} now={now} />)}
        </Card>
      ) : null}

      <HowCard onMore={onMore} />
    </>
  );
}

function Chip({ text }: { text: string }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={{ backgroundColor: c.walletChip, borderRadius: 999, paddingHorizontal: sc(10, k), paddingVertical: sc(5, k) }}>
      <Text type="caption" style={{ color: fixed.walletInk }}>{text}</Text>
    </View>
  );
}

function Row({ x, now }: { x: BonusItem; now: number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const done = x.left === 0;
  const name = x.venue ?? x.onlyAt ?? 'Medeo';
  const end = new Date(x.expiresAt).getTime();
  const span = Math.max(1, end - new Date(x.at).getTime());
  const frac = Math.min(1, Math.max(0, (end - now) / span));
  const where = x.onlyAt ? t('тек осы мекемеде') : t('кез келген мекемеде');
  return (
    <View style={{ gap: z(8), opacity: done ? 0.5 : 1 }} testID={`bonus-row-${x.id}`}>
      <View style={[s.row, { gap: z(12) }]}>
        <View style={[st.center, { width: z(40), height: z(40), borderRadius: z(10), overflow: 'hidden', backgroundColor: c.surface2 }]}>
          {x.photo ? <Image source={x.photo} style={StyleSheet.absoluteFill} contentFit="cover" /> : <Icon name="gSpark" size={z(20)} color="accentInk" />}
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1}>{name}</Text>
          <Text type="caption" color="ink2" numberOfLines={1}>{done ? t('толық жұмсалды') : `${tt('{0} дейін', [ddmm(new Date(x.expiresAt))])} · ${where}`}</Text>
        </View>
        <Text type="bodyStrong">{money(x.left)}</Text>
      </View>
      {!done ? (
        <View style={{ marginLeft: z(52), height: z(4), borderRadius: z(2), backgroundColor: c.off, overflow: 'hidden' }} accessibilityElementsHidden>
          <View style={{ width: `${Math.round(frac * 100)}%`, height: '100%', backgroundColor: c.accent }} />
        </View>
      ) : null}
    </View>
  );
}

const STEPS = [
  { title: 'Пакет мерзімі бітті', sub: 'бірлік қалса' },
  { title: '3 күн күту', sub: 'күту кезеңі' },
  { title: 'Бонус түседі', sub: '3 ай жарамды' },
] as const;

function HowCard({ onMore }: { onMore: () => void }) {
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <Card style={{ padding: z(16), gap: z(12) }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text type="bodyStrong">{t('Бонус қалай түседі')}</Text>
        <Pressable testID="bonus-how-more" accessibilityRole="button" hitSlop={8} onPress={onMore} scaleTo={0.94}>
          <Text type="caption" color="accentInk">{`${t('Толығырақ')} ›`}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: z(8) }}>
        {STEPS.map((x, i) => (
          <View key={x.title} style={{ flex: 1, gap: z(6) }}>
            <StepDot n={i + 1} last={i === STEPS.length - 1} />
            <Text type="caption">{t(x.title)}</Text>
            <Text type="micro" color="ink3">{t(x.sub)}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** onPage — парақтың үстінде (карточканың ішінде емес): дөңгелегі ақ, карточкада — сұрғылт */
function StepDot({ n, last, onPage }: { n: number; last: boolean; onPage?: boolean }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={[st.center, { width: sc(28, k), height: sc(28, k), borderRadius: 999, backgroundColor: last ? c.accent : onPage ? c.well : c.accentSoft }]}>
      <Text type="caption" style={{ color: last ? c.dOnAccent : c.accentInk }}>{String(n)}</Text>
    </View>
  );
}

const SHEET_STEPS = [
  { title: 'Пакет мерзімі бітті', text: 'Бірліктер толық пайдаланылмаса, ақшаңыз күймейді.' },
  { title: '3 күн күту кезеңі', text: 'Осы уақыттан кейін қалған бірлік есептеледі.' },
  { title: 'Бонус түседі', text: 'Қалған бірліктің құны сол мекемеде 3 ай жарамды.' },
] as const;

function HowSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <Sheet open={open} onClose={onClose} corner={28}>
      <View style={{ gap: z(16) }} testID="bonus-how-sheet">
        <Text type="h2">{t('Бонус қалай түседі')}</Text>
        <View>
          {SHEET_STEPS.map((x, i) => (
            <View key={x.title} style={{ flexDirection: 'row', gap: z(12) }}>
              <View style={{ alignItems: 'center' }}>
                <StepDot n={i + 1} last={i === SHEET_STEPS.length - 1} onPage />
                {i < SHEET_STEPS.length - 1 ? <View style={{ width: 2, height: z(34), backgroundColor: c.rail }} /> : null}
              </View>
              <View style={{ flex: 1, gap: z(2), paddingTop: z(4), paddingBottom: i < SHEET_STEPS.length - 1 ? z(8) : 0 }}>
                <Text type="bodyStrong">{t(x.title)}</Text>
                <Text type="caption" color="ink2">{t(x.text)}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={{ backgroundColor: c.dSurface, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12), gap: z(4) }}>
          <Text type="caption" color="ink3">{t('Мысал')}</Text>
          <Text type="body">{t('Латте пакетінде 2 латте қалды. Мерзімі біткен соң 3 күннен кейін 2 латтенің құны бонус болып түседі.')}</Text>
        </View>
        <View style={{ backgroundColor: c.well, borderRadius: z(16), paddingHorizontal: z(14), paddingVertical: z(12) }}>
          <Text type="caption" color="accentInk">{t('28 қарашаға дейін алынған пакеттердің бонусы кез келген мекемеде 12 ай жарамды.')}</Text>
        </View>
        <BigButton title={t('Түсінікті')} onPress={onClose} testID="bonus-how-ok" />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
