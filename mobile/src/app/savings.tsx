// 17-B — Үнем · айлар бағаны (Figma 94:87): ақ карточка (шегініс 16, аралық 12) — «Қараша айында үнемдедіңіз» 14 Medium ink2,
// сома 40 ExtraBold + өткен аймен айырма (greenSoft белгі), 6 ай бағаны (ені 49, аралық 10; санат бойынша бөлінген: шаштараз — күлгін,
// кофе — жасыл, тағам — қызғылт сары; аралығы 2, бұрыш 2; ағымдағы ай — қою жазу және үстінде мәні), санат блоктары (soft фон, бұрыш 12);
// 3 көрсеткіш (бірлік, белсенді пакет, орташа үнем / бірлік — жасыл); «Пакеттер бойынша» тізімі; ереже ескертпесі.
// 17-E1 — бос: теңге суреті, «Әзірге үнем жоқ», «Ұсыныстарды көру».
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { photoBg } from '@/catalog/OfferCard';
import { money, useT } from '@/i18n';
import { cap, monthName, monthShort } from '@/packs/time';
import { useSavings, type Savings } from '@/profile/api';
import { BigButton, Card, Note, Page } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Sway } from '@/ui/Sway';
import { Skeleton } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { ErrorBlock } from '@/ui/States';
import { Text } from '@/ui/Text';
import { RollNumber } from '@/ui/RollNumber';
import { fonts } from '@/theme/tokens';

const COIN = require('../../assets/tiles/b_coins.webp');
type Kind = 'food' | 'coffee' | 'hair';
const KIND: Record<Kind, { label: string; color: ColorName; soft: ColorName }> = {
  food: { label: 'Тағам', color: 'orange', soft: 'orangeSoft' },
  coffee: { label: 'Кофе', color: 'green', soft: 'greenSoft' },
  hair: { label: 'Шаштараз', color: 'violet', soft: 'violetSoft' },
};
const ORDER: Kind[] = ['hair', 'coffee', 'food']; // жоғарыдан төмен
const BAR_MAX = 156;

export default function SavingsScreen() {
  const { t } = useT();
  const q = useSavings();
  const d = q.data;
  const empty = d && d.months.every((m) => m.total === 0);
  return (
    <Page title={t('Үнем')} gap={8} testID="savings-page" bottom={empty ? <BigButton title={t('Ұсыныстарды көру')} onPress={() => router.navigate('/')} /> : undefined}>
      {q.isLoading && !d ? <><Skeleton height={375} radius={16} /><Skeleton height={87} radius={16} /></>
        : q.isError && !d ? <ErrorBlock onRetry={() => void q.refetch()} />
          : empty ? <EmptySavings /> : d ? <Body d={d} /> : null}
    </Page>
  );
}

function EmptySavings() {
  const { t } = useT();
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingTop: 110, paddingHorizontal: 24 }} testID="savings-empty">
      <Sway><Image source={COIN} style={{ width: 150, height: 150 }} contentFit="contain" /></Sway>
      <Text size={22} weight="bold" style={{ textAlign: 'center' }}>{t('Әзірге үнем жоқ')}</Text>
      <Text size={15} color="ink2" style={{ textAlign: 'center' }} lineHeight={21}>{t('Алғашқы пакетті сатып алып, пайдаланыңыз — үнем осында көрінеді.')}</Text>
    </View>
  );
}

function Body({ d }: { d: Savings }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const cur = d.current;
  const m = Number(cur.month.slice(5, 7)) - 1;
  const max = Math.max(1, ...d.months.map((x) => x.total));
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) => cur.byKind[k] > 0);
  return (
    <>
      <Card style={{ padding: 16, gap: 12 }}>
        <Text size={14} weight="medium" color="ink2">{tt('{0} айында үнемдедіңіз', [monthName(m, lang)])}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <RollNumber money from0 value={cur.total} testID="savings-total" textStyle={{ fontFamily: fonts.bold, fontSize: 40, color: c.ink }} />
          {cur.deltaPrev ? (
            <View style={[s.delta, { backgroundColor: cur.deltaPrev > 0 ? c.greenSoft : c.fill }]}>
              <Icon name="trend" size={14} color={cur.deltaPrev > 0 ? 'greenInk' : 'ink2'} />
              <Text size={13} weight="semibold" color={cur.deltaPrev > 0 ? 'greenInk' : 'ink2'}>{`${cur.deltaPrev > 0 ? '+' : '−'}${money(Math.abs(cur.deltaPrev))}`}</Text>
            </View>
          ) : null}
        </View>
        <View style={s.bars} accessibilityElementsHidden>
          {d.months.map((x, i) => {
            const last = i === d.months.length - 1;
            const h = Math.round((x.total / max) * BAR_MAX);
            const mi = Number(x.month.slice(5, 7)) - 1;
            return (
              <View key={x.month} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                {last && x.total ? <Text size={12} weight="semibold">{money(x.total).replace(' ₸', '')}</Text> : null}
                <GrowBar h={Math.max(h, x.total ? 6 : 2)} i={i}>
                  {x.total ? ORDER.filter((k) => x.byKind[k] > 0).map((k, j) => (
                    <View key={k} style={{ flex: x.byKind[k], minHeight: 2, borderRadius: j ? 2 : 0, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: c[KIND[k].color], opacity: last ? 1 : 0.45 }} />
                  )) : <View style={{ height: 2, borderRadius: 1, backgroundColor: c.track }} />}
                </GrowBar>
                <Text size={12} weight={last ? 'bold' : 'medium'} color={last ? 'ink' : 'ink3'}>{cap(monthShort(mi, lang).toLowerCase())}</Text>
              </View>
            );
          })}
        </View>
        {kinds.length ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {kinds.map((k) => (
              <View key={k} style={[s.kind, { backgroundColor: c[KIND[k].soft] }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[s.dot, { backgroundColor: c[KIND[k].color] }]} />
                  <Text size={12} weight="semibold" color="ink2">{t(KIND[k].label)}</Text>
                </View>
                <Text size={15} weight="bold">{money(cur.byKind[k])}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat n={String(cur.units)} label={t('бірлік пайдаланылды')} />
        <Stat n={String(cur.activePacks)} label={t('пакет белсенді')} />
        <Stat n={money(cur.avgPerUnit)} label={t('орташа үнем / бірлік')} green />
      </View>
      {d.byOffer?.length ? (
        <Card style={{ padding: 16 }}>
          <Text size={17} weight="bold">{t('Пакеттер бойынша')}</Text>
          {d.byOffer.map((x, i) => (
            <View key={x.slug} style={[s.row, i < d.byOffer!.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
              <View style={[s.pic, { backgroundColor: c[photoBg[x.kind]] }]}>{x.photo ? <Image source={{ uri: x.photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text size={15} weight="semibold" numberOfLines={1}>{x.title}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[s.dot, { backgroundColor: c[KIND[x.kind].color] }]} />
                  <Text size={13} color="ink2">{`${t(KIND[x.kind].label)} · ${tt('{0} рет', [x.units])}`}</Text>
                </View>
              </View>
              <Text size={15} weight="bold" color="greenInk">{`+${money(x.saving)}`}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Note icon="gInfo" bg="fill">{t('Үнем = бөлек баға мен пакет бағасының айырмасы × пайдаланылған бірлік саны.')}</Note>
    </>
  );
}

function Stat({ n, label, green }: { n: string; label: string; green?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={[s.stat, { backgroundColor: c.surface }]}>
      <Text size={22} weight="bold" color={green ? 'greenInk' : 'ink'} numberOfLines={1} adjustsFontSizeToFit>{n}</Text>
      <Text size={12} weight="medium" color="ink2">{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  delta: { height: 26, borderRadius: 12, paddingLeft: 8, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 10, minHeight: 187 },
  kind: { flex: 1, borderRadius: 12, padding: 10, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  stat: { flex: 1, borderRadius: 16, padding: 14, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  pic: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden' },
});

// Баған (анимация №9, Патша 2026-12-01): ашылғанда төменнен кезекпен өседі (0 → биіктігі, 70 мс аралықпен), UI-ағында.
function GrowBar({ h, i, children }: { h: number; i: number; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(reduce ? h : 0);
  useEffect(() => { v.set(reduce ? h : withDelay(120 + i * 70, withTiming(h, { duration: 600, easing: Easing.out(Easing.cubic) }))); }, [h, i, reduce, v]);
  const a = useAnimatedStyle(() => ({ height: v.get() }));
  return <Animated.View style={[{ width: '100%', gap: 2, justifyContent: 'flex-end', overflow: 'hidden' }, a]}>{children}</Animated.View>;
}
