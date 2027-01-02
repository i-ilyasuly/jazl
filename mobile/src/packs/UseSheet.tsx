// «Қолдану» парағы — Duet 09 v1-b «тақтайшалар» (Figma 834:5217, қараңғысы 834:5379). Өлшемдер Figma 393 × k.
// Тәсілдер: тамақ — Сканер · Жоспарлау · Тапсырыс; шаштараз — Жазылу · Сканер;
// «тек алдын ала жоспар» пакеті және кофе — парақ ашылмайды, бірден өтеді.
// Құрылымы: тақырып (фото 48 · атауы H3 · «мекеме · 3 / 4 донер қалды» · ✕ 32) → «ҚАЛАЙ АЛАСЫЗ?» (Micro) →
// тақтайшалар (таңдалғаны — accentSoft фон + 1,5 accent жиек + accent белгіше; қалғаны — $surface + 1 $line жиек) →
// таңдалған тәсілдің 3 қадамы ($surface карточка) → жалғыз негізгі батырма (жазуы тәсілге қарай).
// Figma-да тек «Сканер» қадамдары салынған; «Жоспарлау» мен «Тапсырыс» қадамдары сол үлгімен, нақты ағынға сай жазылды.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatClosedUntil } from '@/catalog/model';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';
import { usePackBranches, type Branch } from './api';
import type { PackVM } from './view';

type Way = 'scan' | 'plan' | 'order';

export function waysOf(vm: PackVM): Way[] {
  if (vm.planOnly) return ['plan'];
  if (vm.kind === 'coffee' || !vm.preorder) return ['scan'];
  if (vm.kind === 'hair') return ['plan', 'scan'];
  return ['scan', 'plan', 'order'];
}

export function go(way: Way, packId: string) {
  if (way === 'scan') router.push({ pathname: '/scanner', params: { pack: packId } });
  else if (way === 'plan') router.push({ pathname: '/plan/[pack]', params: { pack: packId } });
  else router.push({ pathname: '/order/[pack]', params: { pack: packId } });
}

/** «Қолдану» басылғанда: бір ғана жол болса — бірден өтеді, әйтпесе парақ ашылады */
export function useUse() {
  const [vm, setVm] = useState<PackVM | null>(null);
  const start = (x: PackVM) => { const w = waysOf(x); if (w.length === 1) go(w[0], x.pack.id); else setVm(x); };
  const sheet = <UseSheet vm={vm} onClose={() => setVm(null)} />;
  return { start, sheet };
}

const KIND_ICON = { food: 'burger', coffee: 'cup', hair: 'scissors' } as const;
const WAY_ICON: Record<Way, IconName> = { scan: 'qr', plan: 'calendar', order: 'bag' };

/** Бірнеше жабық филиалдың ішінен ең ерте ашылатынын таңдайды */
function earliestClosed(list: Branch[] | undefined): Branch | null {
  if (!list?.length) return null;
  const withUntil = list.filter((b) => Boolean(b.until));
  if (!withUntil.length) return list.find((b) => Boolean(b.reason)) ?? null;
  const rank = (u: string) => (/^\d{2}:\d{2}$/.test(u) ? `0_${u}` : `1_${u}`);
  return [...withUntil].sort((a, b) => rank(a.until!).localeCompare(rank(b.until!)))[0] ?? null;
}

export function UseSheet({ vm, onClose }: { vm: PackVM | null; onClose: () => void }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = usePageScale();
  const s = useScaled(base);
  const brQ = usePackBranches(vm?.pack.id);
  const ways = vm ? waysOf(vm) : [];
  const allVenueClosed = Boolean(brQ.data && brQ.data.length > 0 && brQ.data.every((b) => b.venueClosed));
  const allClosed = Boolean(brQ.data && brQ.data.length > 0 && brQ.data.every((b) => !b.open));
  const bestClosed = earliestClosed(brQ.data);
  const nextUntil = bestClosed?.until ?? null;
  const closedReason = bestClosed?.reason ?? null;
  const [pick, setPick] = useState<Way | null>(null);
  const fallbackWay = allClosed && !allVenueClosed && ways.includes('plan') ? 'plan' : ways[0];
  const sel = pick && ways.includes(pick) ? pick : fallbackWay;
  const close = () => { setPick(null); onClose(); };
  if (!vm) return <Sheet open={false} onClose={close}>{null}</Sheet>;

  const hair = vm.kind === 'hair';
  const p = vm.pack;
  const label: Record<Way, string> = { scan: t('Сканер'), plan: hair ? t('Жазылу') : t('Жоспарлау|ctx:tile'), order: t('Тапсырыс') };
  const badge: Record<Way, string> = { scan: t('Ең жылдам'), plan: t('уақытқа'), order: t('алып кету') };
  const how: Record<Way, string> = {
    scan: t('Сканер қалай жұмыс істейді'),
    plan: hair ? t('Жазылу қалай жұмыс істейді') : t('Жоспарлау қалай жұмыс істейді'),
    order: t('Тапсырыс қалай жұмыс істейді'),
  };
  const steps: Record<Way, string[]> = {
    scan: [
      t('Кассадағы Medeo QR-ын табыңыз'),
      t('Камераны QR-ға бағыттаңыз'),
      // «2 / 4» бөлінбейтін бос орынмен — жол «2 /» деп үзілмейді
      tt('Пакеттен 1 {0} шегеріледі, {1} қалады. Ақша төленбейді', [vm.unitWord(1), `${Math.max(0, p.unitsLeft - 1)}\u00a0/\u00a0${p.unitsTotal}`]),
    ],
    plan: [
      t('Күн мен уақытты таңдаңыз'),
      hair ? t('Шебер сізді сол уақытта күтеді') : t('Мекеме дәл сол уақытқа дайындайды'),
      t('Барған кезде кодты айтасыз. Ақша төленбейді'),
    ],
    order: [
      t('Тапсырысты қазір жібересіз'),
      t('Дайын болғанда хабарлама келеді'),
      t('Кассирге кодты айтып, алып кетесіз. Ақша төленбейді'),
    ],
  };
  const cta: Record<Way, string> = { scan: t('QR-ды сканерлеу'), plan: t('Уақытты таңдау'), order: t('Тапсырыс беру') };
  const closedParts = [t('Мекеме қазір жабық')];
  if (nextUntil) closedParts.push(formatClosedUntil(nextUntil, lang));
  if (closedReason && closedReason !== 'closing_soon') closedParts.push(closedReason);
  const closedNote = allVenueClosed ? t('Мекеме жабылған — қолдауға хабарласыңыз') : closedParts.join(' · ');
  const loadingBranches = Boolean(brQ.isLoading);
  const blocked = allVenueClosed || (allClosed && sel !== 'plan');

  return (
    <Sheet open onClose={close}>
      {/* Sheet ішкі аралығы 14 — Figma-да тұтқадан тақырыпқа дейін 16 */}
      <View style={s.body} testID="use-sheet">
        <View style={s.head}>
          <View style={[s.photo, { backgroundColor: c.fill }]}>
            {vm.photo ? <Image source={{ uri: vm.photo }} style={s.img} contentFit="cover" recyclingKey={p.id} />
              : <Icon name={KIND_ICON[vm.kind]} size={sc(24, k)} color="ink2" />}
          </View>
          <View style={s.title}>
            <Text type="h3" numberOfLines={1} accessibilityRole="header">{vm.name}</Text>
            <Text type="caption" color="ink2" numberOfLines={1}>{[vm.venueName, tt('{0} / {1} {2} қалды', [p.unitsLeft, p.unitsTotal, vm.unitWord(p.unitsTotal)])].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable testID="use-close" accessibilityRole="button" accessibilityLabel={t('Жабу')} onPress={close} hitSlop={8} style={[s.close, { backgroundColor: c.fill }]}>
            <Text type="bodyStrong" color="ink2">✕</Text>
          </Pressable>
        </View>

        {allClosed ? (
          <View testID="use-closed" style={{ backgroundColor: c.warningSoft, borderRadius: sc(12, k), paddingVertical: sc(10, k), paddingHorizontal: sc(12, k), flexDirection: 'row', alignItems: 'center', gap: sc(8, k) }}>
            <Icon name="clock" size={sc(18, k)} color="warning" />
            <Text type="caption" color="warning" style={{ flex: 1 }}>{closedNote}</Text>
          </View>
        ) : null}

        <Text type="micro" color="ink3" style={{ textTransform: 'uppercase' }}>{t('Қалай аласыз?')}</Text>

        <View style={s.tiles} accessibilityRole="radiogroup">
          {ways.map((w) => {
            const on = w === sel;
            return (
              <Pressable key={w} testID={`way-${w}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.97} onPress={() => setPick(w)}
                style={[s.tile, on ? { backgroundColor: c.picked, borderColor: c.accent, borderWidth: 1.5 } : { backgroundColor: c.dSurface, borderColor: c.cellLine, borderWidth: 1 }]}>
                <View style={[s.ic, { backgroundColor: on ? c.accent : c.surface2 }]}>
                  <Icon name={WAY_ICON[w]} size={sc(22, k)} color={on ? 'dOnAccent' : 'ink'} />
                </View>
                <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{label[w]}</Text>
                <View style={[s.badge, w === 'scan' ? { backgroundColor: c.successSoft } : null]}>
                  <Text type="micro" color={w === 'scan' ? 'success' : 'ink3'} numberOfLines={1}>{badge[w]}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={[s.steps, { backgroundColor: c.dSurface }]} testID="use-steps">
          <Text type="bodyStrong">{how[sel]}</Text>
          {steps[sel].map((x, i) => (
            <View key={i} style={s.step}>
              <View style={[s.num, { backgroundColor: c.accentSoft }]}><Text type="micro" color="accentInk">{String(i + 1)}</Text></View>
              <Text type="caption" color="ink2" style={{ flex: 1 }}>{x}</Text>
            </View>
          ))}
        </View>

        <Button testID="use-continue" title={allVenueClosed ? t('Мекеме жабылған') : blocked ? t('Мекеме қазір жабық') : cta[sel]} loading={loadingBranches} disabled={blocked || loadingBranches} onPress={() => { const id = p.id; close(); go(sel, id); }} />
      </View>
    </Sheet>
  );
}

const base = StyleSheet.create({
  body: { marginTop: 2, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photo: { width: 48, height: 48, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  img: { width: 40, height: 40 },
  title: { flex: 1, gap: 2 },
  close: { width: 32, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  // Figma-да жиек өлшемге кіреді: таңдалған тақтайша 131, қалғаны 130 — қатар жоғарыдан тураланады
  tiles: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  tile: { flex: 1, borderRadius: 16, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 8, alignItems: 'center', gap: 8 },
  ic: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: 999, paddingVertical: 2, paddingHorizontal: 6 },
  steps: { borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, gap: 12 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  num: { width: 24, height: 24, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
