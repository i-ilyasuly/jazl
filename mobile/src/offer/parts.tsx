// Ұсыныс бетінің бөліктері (Figma 04; Duet 2 · 05 v2-a бөлімдері — offer/v2.tsx). Өлшемдер Figma-дан (393 ені).
// Сипаттама ережелері mini app-тан (Offer.tsx, ui/Rich.tsx): сегменттер { g } — жасыл, { b } — көк; «• » басталған жол — тізім;
// мекеме жазған мәтінде *жасыл*, _көк_, «> » — ақпарат жолы.
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { Seg } from '@/catalog/types';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale, useScaled } from '@/ui/scale';
import { Text, type TxtProps } from '@/ui/Text';

/** Сегменттер: жасыл/көк ерекшелеу */
export function Segs({ list, base }: { list: Seg[]; base?: Partial<TxtProps> }) {
  const { c } = useTheme();
  return (
    <Text size={15} {...base}>
      {list.map((x, i) => typeof x === 'string' ? <Fragment key={i}>{x}</Fragment>
        : 'g' in x ? <Text key={i} size={(base?.size ?? 15) as TxtProps['size']} style={{ color: c.success }}>{x.g}</Text>
          : <Text key={i} size={(base?.size ?? 15) as TxtProps['size']} weight="semibold" style={{ color: c.accentInk }}>{x.b}</Text>)}
    </Text>
  );
}

/** Мекеме жазған мәтін: *жасыл*, _көк_ (mini app Rich) */
function inline(t: string): Seg[] {
  return t.split(/(\*[^*]+\*|_[^_]+_)/g).filter(Boolean).map((p) =>
    p.startsWith('*') && p.endsWith('*') && p.length > 2 ? { g: p.slice(1, -1) } : p.startsWith('_') && p.endsWith('_') && p.length > 2 ? { b: p.slice(1, -1) } : p);
}
/** Сипаттаманы жолдарға бөлу (сегменттер не белгіленген мәтін) */
export function aboutLines(about: string | Seg[]): { bullet: boolean; segs: Seg[] }[] {
  const lines: Seg[][] = [[]];
  const list: Seg[] = typeof about === 'string' ? [about] : about;
  for (const x of list) {
    if (typeof x !== 'string') { lines[lines.length - 1].push(x); continue; }
    x.split('\n').forEach((part, i) => { if (i) lines.push([]); if (part) lines[lines.length - 1].push(...(typeof about === 'string' ? inline(part) : [part])); });
  }
  return lines.filter((l) => l.length).map((l) => {
    const first = l[0];
    const bullet = typeof first === 'string' && (first.startsWith('• ') || first.startsWith('> '));
    return { bullet, segs: bullet ? [(first as string).slice(2), ...l.slice(1)] : l };
  });
}

export function About({ about }: { about: string | Seg[] }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const lines = aboutLines(about);
  const long = lines.length > 4 || lines.reduce((n, l) => n + l.segs.map((x) => (typeof x === 'string' ? x : 'g' in x ? x.g : x.b)).join('').length, 0) > 180;
  const shown = open || !long ? lines : lines.slice(0, 3);
  const k = usePageScale();
  return (
    <View style={{ gap: sc(14, k) }}>
      <View style={{ gap: sc(4, k) }}>
        {shown.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: sc(8, k) }}>
            {l.bullet ? <Text size={15} color="ink2" lineHeight={22}>•</Text> : null}
            <View style={{ flex: 1 }}><Segs list={l.segs} base={{ color: 'ink2', lineHeight: 22, numberOfLines: !open && long && i === shown.length - 1 ? 2 : undefined }} /></View>
          </View>
        ))}
      </View>
      {long ? (
        <Pressable testID="about-more" onPress={() => setOpen(!open)} scaleTo={0.98} hitSlop={10} style={{ alignSelf: 'flex-start' }}>
          <Text size={14} weight="semibold" style={{ textDecorationLine: 'underline' }}>{open ? t('Жасыру') : t('Толығырақ')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** «Пакетіңіз белсенді»: successSoft фон, сақина 48 (5 px, success), қалған дана */
export function ActivePack({ left, total, meta }: { left: number; total: number; meta: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const r = 21.5, len = 2 * Math.PI * r, p = total > 0 ? left / total : 0;
  const k = usePageScale();
  const S = useScaled(s);
  const d = sc(48, k);
  return (
    <View testID="active-pack" style={[S.pack, { backgroundColor: c.successSoft }]}>
      <View style={{ width: d, height: d, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={d} height={d} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
          <Circle cx={24} cy={24} r={r} stroke={c.elevated} strokeWidth={5} fill="none" />
          <Circle cx={24} cy={24} r={r} stroke={c.success} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${len * p} ${len}`} transform="rotate(-90 24 24)" />
        </Svg>
        <Text size={17} weight="bold">{left}</Text>
      </View>
      <View style={{ flex: 1, gap: sc(2, k) }}>
        <Text size={15} weight="semibold">{t('Пакетіңіз белсенді')}</Text>
        <Text size={13} color="ink2">{meta}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pack: { borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
