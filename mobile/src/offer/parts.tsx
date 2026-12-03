// Ұсыныс бетінің бөліктері (Figma 04 «Ұсыныс беті · толық скролл»). Өлшемдер Figma-дан (393 ені).
// Сипаттама ережелері mini app-тан (Offer.tsx, ui/Rich.tsx): сегменттер { g } — жасыл, { b } — көк; «• » басталған жол — тізім;
// мекеме жазған мәтінде *жасыл*, _көк_, «> » — ақпарат жолы.
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { photoBg } from '@/catalog/OfferCard';
import type { OfferVM } from '@/catalog/model';
import type { Seg } from '@/catalog/types';
import { money, useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Text, type TxtProps } from '@/ui/Text';

/** Ақ блок (Figma: бұрыш 16, шегініс 20/14, тақырып 20 SemiBold, аралық 14) */
export function Block({ title, children, testID, pad = true }: { title?: string; children: ReactNode; testID?: string; pad?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={[s.block, { backgroundColor: c.surface }, pad ? s.blockPad : null]}>
      {title ? <Text size={20} weight="semibold" accessibilityRole="header">{title}</Text> : null}
      {children}
    </View>
  );
}

/** Сегменттер: жасыл/көк ерекшелеу */
export function Segs({ list, base }: { list: Seg[]; base?: Partial<TxtProps> }) {
  const { c } = useTheme();
  return (
    <Text size={15} {...base}>
      {list.map((x, i) => typeof x === 'string' ? <Fragment key={i}>{x}</Fragment>
        : 'g' in x ? <Text key={i} size={(base?.size ?? 15) as TxtProps['size']} style={{ color: c.greenInk }}>{x.g}</Text>
          : <Text key={i} size={(base?.size ?? 15) as TxtProps['size']} weight="semibold" style={{ color: c.blue }}>{x.b}</Text>)}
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
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        {shown.map((l, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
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

/** «Пакет шарттары»: тізім (жасыл/көк ерекшеленеді) + параметрлер кестесі (белгі 104, мән 14 Medium) */
export function Terms({ includes, rows }: { includes: Seg[]; rows: [string, string][] }) {
  const { c } = useTheme();
  return (
    <>
      {includes.length ? (
        <View style={{ gap: 8 }}>
          {includes.map((x, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <View style={[s.bulletDot, { backgroundColor: typeof x !== 'string' && 'g' in x ? c.greenInk : c.ink2 }]} />
              <View style={{ flex: 1 }}><Segs list={[x]} /></View>
            </View>
          ))}
        </View>
      ) : null}
      {includes.length ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
      <View style={{ gap: 12 }}>
        {rows.map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', gap: 12 }}>
            <Text size={14} color="ink3" style={{ width: 104 }}>{k}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={14} weight="medium" lineHeight={20}>{v.split('\n')[0]}</Text>
              {v.includes('\n') ? <Text size={13} color="ink3" lineHeight={18}>{v.slice(v.indexOf('\n') + 1)}</Text> : null}
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

/** «Қалай қолданамын?»: 3 түсті тақта (111×132, бұрыш 12) */
export function HowTo() {
  const { c } = useTheme();
  const { t } = useT();
  const steps: [ColorName, ColorName, string, string][] = [
    ['orangeSoft', 'orangeInk', 'Төлеңіз', 'Пакет қосымшада сақталады'],
    ['violetSoft', 'violet', 'QR-ды сканерлеңіз', 'Кассир QR көрсетеді'],
    ['greenSoft', 'greenInk', 'Дана азаяды', 'Келесі жолы тағы'],
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {steps.map(([bg, fg, a, b], i) => (
        <View key={a} style={[s.step, { backgroundColor: c[bg] }]}>
          <View style={[s.stepNo, { backgroundColor: c[fg] }]}><Text size={14} weight="bold" style={{ color: c.onAccent }}>{i + 1}</Text></View>
          <Text size={14} weight="semibold" lineHeight={18}>{t(a)}</Text>
          <Text size={12} color="ink2" lineHeight={16}>{t(b)}</Text>
        </View>
      ))}
    </View>
  );
}

/** «Medeo кепілдігі» жолы */
export function GuaranteeRow({ icon, title, text, onPress }: { icon: IconName; title: string; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} scaleTo={0.99} style={s.gRow}>
      <Icon name={icon} size={28} color={icon === 'check' ? 'green' : 'yellow'} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={15} weight="semibold">{title}</Text>
        <Text size={13} color="ink2" lineHeight={18}>{text}</Text>
      </View>
      <Icon name="chev" size={20} color="chev" />
    </Pressable>
  );
}

/** Шағын карточка («Осы мекемеден тағы», «Ұқсас ұсыныстар»): 181×202, фото 161×110 */
export function MiniCard({ o, sub }: { o: OfferVM; sub: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={`mini-${o.slug}`} accessibilityLabel={`${o.name}. ${sub}. ${money(o.price)}`} scaleTo={0.98}
      onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: o.slug } })} style={[s.mini, { backgroundColor: c.surface }]}>
      <View style={[s.miniPhoto, { backgroundColor: c[photoBg[o.kind]] }]}>
        {o.photo ? <Image source={{ uri: o.photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
      </View>
      <View style={{ gap: 2, paddingLeft: 2 }}>
        <Text size={15} weight="semibold" numberOfLines={1}>{o.name}</Text>
        <Text size={12} color="ink3" numberOfLines={1}>{sub}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingTop: 4 }}>
          <Text size={16} weight="bold">{money(o.price)}</Text>
          {o.discount > 0 ? <Text size={12} weight="bold" color="greenInk">{`−${o.discount}%`}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

export function MiniRow({ title, list, subOf }: { title: string; list: OfferVM[]; subOf: (o: OfferVM) => string }) {
  if (!list.length) return null;
  return (
    <View style={{ paddingTop: 8, gap: 12 }}>
      <Text size={20} weight="semibold" accessibilityRole="header" style={{ paddingLeft: 6 }}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingLeft: 6, paddingRight: 8 }}>
        {list.map((o) => <MiniCard key={o.slug} o={o} sub={subOf(o)} />)}
      </ScrollView>
    </View>
  );
}

/** «Пакетіңіз белсенді»: жасыл фон, сақина 48 (5 px), қалған дана */
export function ActivePack({ left, total, meta }: { left: number; total: number; meta: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const r = 21.5, len = 2 * Math.PI * r, p = total > 0 ? left / total : 0;
  return (
    <View testID="active-pack" style={[s.pack, { backgroundColor: c.greenSoft }]}>
      <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={48} height={48} style={StyleSheet.absoluteFill}>
          <Circle cx={24} cy={24} r={r} stroke={c.surface} strokeWidth={5} fill="none" />
          <Circle cx={24} cy={24} r={r} stroke={c.green} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${len * p} ${len}`} transform="rotate(-90 24 24)" />
        </Svg>
        <Text size={17} weight="bold">{left}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={15} weight="semibold">{t('Пакетіңіз белсенді')}</Text>
        <Text size={13} color="ink2">{meta}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  block: { borderRadius: 12, gap: 14 },
  blockPad: { paddingVertical: 20, paddingHorizontal: 14 },
  bulletDot: { width: 6, height: 6, borderRadius: 3 },
  step: { flex: 1, minHeight: 132, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12, paddingRight: 10, gap: 6 },
  stepNo: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  mini: { width: 181, borderRadius: 16, padding: 10, paddingBottom: 14, gap: 8 },
  miniPhoto: { height: 110, borderRadius: 12, overflow: 'hidden' },
  pack: { borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
