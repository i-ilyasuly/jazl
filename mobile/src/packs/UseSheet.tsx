// «Қолдану» парағы (Figma 15): mini app ережесі — тамақ: Сканер · Жоспарлау · Тапсырыс (A); шаштараз: Жазылу · Сканер (E);
// «тек алдын ала жоспар» пакеті: жалғыз жол (F); кофе: парақ ашылмайды — бірден сканер.
// Жол: 64+ биік, бұрыш 16, белгіше 40 (бұрыш 12, жұмсақ фон), атауы 17 SemiBold, түсіндірме 13; таңдалғаны — 2 px қара жиек + ✓.
// Астында ⓘ «Үш жағдайда да ақша төленбейді…», «Бас тарту» + «Жалғастыру».
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import type { PackVM } from './view';

type Way = 'scan' | 'plan' | 'order';

export function waysOf(vm: PackVM): Way[] {
  if (vm.planOnly) return ['plan'];
  if (vm.kind === 'coffee') return ['scan'];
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

const META: Record<Way, { icon: IconName; bg: ColorName; fg: ColorName }> = {
  scan: { icon: 'qr', bg: 'greenSoft', fg: 'greenInk' },
  plan: { icon: 'calendar', bg: 'violetSoft', fg: 'violet' },
  order: { icon: 'bag', bg: 'orangeSoft', fg: 'orange' },
};

export function UseSheet({ vm, onClose }: { vm: PackVM | null; onClose: () => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const ways = vm ? waysOf(vm) : [];
  const [pick, setPick] = useState<Way | null>(null);
  const sel = pick && ways.includes(pick) ? pick : ways[0];
  const text: Record<Way, [string, string]> = {
    scan: [t('Сканер'), t('Мекемедесіз: кассаның QR-ын сканерлеңіз')],
    plan: vm?.kind === 'hair' ? [t('Жазылу'), t('Күн мен уақытты таңдаңыз — шебер сізді күтеді')] : [t('Жоспарлау'), t('Күн мен уақытты таңдаңыз — мекеме дәл сол уақытқа дайындайды')],
    order: [t('Тапсырыс'), t('Қазір: дайын болғанда барып аласыз')],
  };
  const close = () => { setPick(null); onClose(); };
  return (
    <Sheet open={Boolean(vm)} onClose={close}>
      {vm ? (
        <View style={{ paddingHorizontal: 16, gap: 12 }} testID="use-sheet">
          <View style={{ gap: 4 }}>
            <Text size={28} weight="bold" accessibilityRole="header">{t('Қолдану')}</Text>
            <Text size={14} color="ink2" numberOfLines={1}>{[vm.name, vm.venueName, tt('қалды {0} / {1}', [vm.pack.unitsLeft, vm.pack.unitsTotal])].join(' · ')}</Text>
          </View>
          <View style={{ gap: 8 }} accessibilityRole="radiogroup">
            {ways.map((w) => {
              const on = w === sel;
              return (
                <Pressable key={w} testID={`way-${w}`} accessibilityRole="radio" accessibilityState={{ checked: on }} scaleTo={0.99} onPress={() => setPick(w)}
                  style={[s.row, { backgroundColor: c.surface, borderColor: on ? c.ink : 'transparent' }]}>
                  <View style={[s.ic, { backgroundColor: c[META[w].bg] }]}><Icon name={META[w].icon} size={22} color={META[w].fg} /></View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text size={17} weight="semibold">{text[w][0]}</Text>
                    <Text size={13} color="ink2">{text[w][1]}</Text>
                  </View>
                  <View style={[s.radio, on ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.radio }]}>{on ? <Icon name="checkBold" size={14} color="bg" /> : null}</View>
                </Pressable>
              );
            })}
          </View>
          <View style={s.note}>
            <Icon name="info" size={16} color="ink3" />
            <Text size={13} color="ink3" style={{ flex: 1 }}>{t('Ақша төленбейді: пакеттен бір бірлік шегеріледі.')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={close} style={[s.btn, { backgroundColor: c.surface, paddingHorizontal: 22 }]}><Text size={17} weight="semibold">{t('Бас тарту')}</Text></Pressable>
            <Pressable testID="use-continue" onPress={() => { const id = vm.pack.id; close(); go(sel, id); }} style={[s.btn, { flex: 1, backgroundColor: c.ink }]}>
              <Text size={17} weight="semibold" style={{ color: c.bg }}>{t('Жалғастыру')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: { borderRadius: 16, borderWidth: 2, paddingVertical: 12, paddingLeft: 12, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  ic: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingVertical: 4 },
  btn: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
