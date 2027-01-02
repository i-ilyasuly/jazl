// Басты бет: «Белсенді пакеттерім» сақиналары (PackRings) және Ring құрамы.
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useT } from '@/i18n';
import { daysLeft, RING_CARD, ringTone, SOON_DAYS, type Pack } from '@/packs/api';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { sc } from '@/ui/layout/scale';
import { Pressable } from '@/ui/primitives/Pressable';
import { Text } from '@/ui/primitives/Text';

const RING_R = 18, RING_W = 4, RING_GAP = 3;
const RING_LEN = 2 * Math.PI * RING_R, RING_CUT = RING_GAP + RING_W;
function Arc({ from, len, color }: { from: number; len: number; color: string }) {
  // from, len — шеңбер бойындағы ұзындық (0 — жоғарғы нүкте, сағат тілімен)
  const dash = Math.max(len - RING_CUT, 0.01);
  const deg = ((from + RING_CUT / 2) / RING_LEN) * 360 - 90;
  return <Circle cx={20} cy={20} r={RING_R} stroke={color} strokeWidth={RING_W} fill="none" strokeLinecap="round"
    strokeDasharray={`${dash} ${RING_LEN}`} transform={`rotate(${deg} 20 20)`} />;
}
export function Ring({ left, total, tone, k, rest = 'off' }: { left: number; total: number; tone: ColorName; k: number; rest?: ColorName }) {
  const { c } = useTheme();
  const p = total > 0 ? Math.min(Math.max(left / total, 0), 1) : 0;
  // Қалған бөлігінің түсі — мерзіміне қарай жасыл / сары / қызыл (Патша, 2026-12-25; packs/api.ts ringTone), жұмсалған бөлігі — line
  const on = c[tone], off = c[rest];
  // Өте аз не өте көп қалғанда да екі доға көрінеді, саңылаулар тең (мысалы 1/20): ұзындық [CUT, LEN − CUT] аралығында
  const a = Math.min(Math.max(RING_LEN * p, RING_CUT), RING_LEN - RING_CUT);
  return (
    <View style={[s.ring, { width: sc(40, k), height: sc(40, k) }]}>
      <Svg width={sc(40, k)} height={sc(40, k)} viewBox="0 0 40 40" style={StyleSheet.absoluteFill}>
        {p >= 1 || p <= 0 ? (
          <Circle cx={20} cy={20} r={RING_R} stroke={p >= 1 ? on : off} strokeWidth={RING_W} fill="none" />
        ) : (
          <>
            <Arc from={a} len={RING_LEN - a} color={off} />
            <Arc from={0} len={a} color={on} />
          </>
        )}
      </Svg>
      <Text type="bodyStrong">{left}</Text>
    </View>
  );
}

const RINGS_MAX = 4;
export function PackRings({ packs, nameOf, k }: { packs: Pack[]; nameOf: (slug: string) => string; k: number }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  // Мерзімі ең жақыны бірінші (Figma v1-a: «3 күн қалды» чипі сол жақта); басты бетте ең көбі 4 (Патша, 2026-12-01 №14), қалғаны — «Барлығы»
  const shown = [...packs].sort((a, b) => a.validUntil.localeCompare(b.validUntil)).slice(0, RINGS_MAX);
  return (
    <View style={{ gap: sc(10, k) }} testID="home-packs">
      <View style={[s.packsHead, { paddingHorizontal: sc(8, k) }]}>
        <Text type="bodyStrong" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{t('Белсенді пакеттерім')}</Text>
        <Pressable testID="rings-all" accessibilityRole="link" hitSlop={10} feedback="selection" onPress={() => router.navigate('/packs')}>
          <Text type="bodyStrong" color="accentInk">{`${t('Барлығы')} ›`}</Text>
        </Pressable>
      </View>
      {/* Figma: чиптер блок жиегінен 8 (экраннан 16); айналдыру аймағы экран жиегіне дейін */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sc(8, k), paddingLeft: sc(16, k), paddingRight: sc(16, k) }} style={{ marginHorizontal: -sc(8, k) }}>
        {shown.map((p) => {
          const d = daysLeft(p.validUntil), soon = d <= SOON_DAYS, tone = ringTone(d), card = RING_CARD[tone];
          const name = nameOf(p.offerSlug);
          const meta = soon ? tt('{0} күн қалды', [d]) : tt('{0} күн', [d]);
          return (
            <Pressable key={p.id} testID={`ring-${p.id}`} accessibilityLabel={`${name}. ${tt('Қалды: {0} / {1}', [p.unitsLeft, p.unitsTotal])}. ${tt('{0} күн қалды', [d])}`}
              onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
              style={[s.ringCard, { height: sc(60, k), borderRadius: sc(16, k), gap: sc(10, k), paddingLeft: sc(10, k), paddingRight: sc(14, k), backgroundColor: c[card.bg] }]}>
              <Ring left={p.unitsLeft} total={p.unitsTotal} tone={tone} k={k} />
              <View>
                <Text type="caption" numberOfLines={1} style={{ maxWidth: sc(140, k) }}>{name}</Text>
                <Text type="micro" color={card.ink} numberOfLines={1}>{meta}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  ring: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  ringCard: { flexDirection: 'row', alignItems: 'center' },
  packsHead: { flexDirection: 'row', alignItems: 'center' },
});
