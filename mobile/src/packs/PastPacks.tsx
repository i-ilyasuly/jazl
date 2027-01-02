// Duet 2 · 29 v3-o «Белсенді пакет жоқ» (Figma 916:6429, түнгі 916:6517): белсенді пакет жоқ, бірақ бұрын алған клиентке.
// Түсіндірме (surface, r18, p16): 48 surface2 дөңгелек + сағат 24 (ink2), «Белсенді пакет жоқ» 16 semibold,
// «Соңғы пакетіңіз 12 желтоқсанда толық қолданылды» 13/18 ink2 → «Бұрын алғандарыңыз» 17 bold → тізім (surface, r18): әр жол p14,
// 44 accentSoft дөңгелек + дүкен 22 (accentInk), атауы 15 semibold, «мекеме · N рет алдыңыз» 13 ink2, бағасы 14 semibold,
// «Қайта алу» (accentSoft, 12×9, жаңарту 16 + 13 semibold accentInk) → «Жаңа ұсыныстарды көру» (surface батырма, толық ені).
// Ешқашан пакет алмаған клиентке бұрынғы сыйлық суретті бос күй қалады.
import { router } from 'expo-router';
import { useContext, useMemo } from 'react';
import { View } from 'react-native';

import { byLang, money, useT } from '@/i18n';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';
import { packState } from './api';
import { dayMonth } from './time';
import type { PackVM } from './view';

/** Жатыс септігі: «желтоқсанда», «қыркүйекте» */
const MON_LOC_KK = [`қаңтарда`, `ақпанда`, `наурызда`, `сәуірде`, `мамырда`, `маусымда`, `шілдеде`, `тамызда`, `қыркүйекте`, `қазанда`, `қарашада`, `желтоқсанда`];
/** Тізімде ең көбі осынша ұсыныс (ең соңғы алынғаны бірінші) */
const MAX_ROWS = 5;

type Row = { vm: PackVM; times: number };

/** Бұрынғы пакеттер ұсыныс бойынша топталады: соңғы алынғаны бірінші, «N рет» — сол ұсынысты неше рет алғаны */
export function pastRows(all: PackVM[]): Row[] {
  const by = new Map<string, Row>();
  for (const vm of [...all].sort((a, b) => Date.parse(b.pack.createdAt) - Date.parse(a.pack.createdAt))) {
    const r = by.get(vm.pack.offerSlug);
    if (r) r.times += 1; else by.set(vm.pack.offerSlug, { vm, times: 1 });
  }
  return [...by.values()].slice(0, MAX_ROWS);
}

/** Соңғы аяқталған пакет: толық қолданылды ма, мерзімі бітті ме — және қай күні */
export function lastEnd(all: PackVM[]): { used: boolean; at: Date } | null {
  let best: { used: boolean; at: Date } | null = null;
  for (const { pack: p } of all) {
    const used = p.unitsLeft === 0 && packState(p) !== 'closed'; // жабылған пакет толық қолданылған жоқ
    const at = new Date(used ? (p.usedAt ?? p.validUntil) : p.validUntil);
    if (!best || at > best.at) best = { used, at };
  }
  return best;
}

export function PastPacks({ all }: { all: PackVM[] }) {
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const k = useContext(TextScale);
  const z = (n: number) => sc(n, k);
  const rows = useMemo(() => pastRows(all), [all]);
  const end = useMemo(() => lastEnd(all), [all]);
  const date = end ? byLang(lang, { kk: `${end.at.getDate()} ${MON_LOC_KK[end.at.getMonth()]}`, ru: dayMonth(end.at, lang), en: dayMonth(end.at, lang) }) : '';
  const sub = !end ? null : end.used ? tt('Соңғы пакетіңіз {0} толық қолданылды', [date]) : tt('Соңғы пакетіңіздің мерзімі {0} бітті', [date]);
  return (
    <View style={{ gap: z(16), paddingTop: z(8) }} testID="packs-past">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(14), padding: z(16), borderRadius: z(18), backgroundColor: c.dSurface }}>
        <View style={{ width: z(48), height: z(48), borderRadius: 999, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="gClock" size={z(24)} color="ink2" />
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text exact size={16} weight="semibold" tracking={0}>{t('Белсенді пакет жоқ')}</Text>
          {sub ? <Text exact size={13} lineHeight={18} tracking={0} color="ink2" testID="packs-past-sub">{sub}</Text> : null}
        </View>
      </View>
      <Text exact size={17} weight="bold" tracking={0} accessibilityRole="header">{t('Бұрын алғандарыңыз')}</Text>
      <View style={{ borderRadius: z(18), backgroundColor: c.dSurface }}>
        {rows.map(({ vm, times }) => (
          <View key={vm.pack.offerSlug} style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(14) }} testID={`past-${vm.pack.offerSlug}`}>
            <View style={{ width: z(44), height: z(44), borderRadius: 999, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="gStore" size={z(22)} color="accentInk" />
            </View>
            <View style={{ flex: 1, gap: z(2) }}>
              <Text exact size={15} weight="semibold" tracking={0} numberOfLines={1}>{vm.name}</Text>
              <Text exact size={13} tracking={0} color="ink2" numberOfLines={1}>{[vm.venueName, tt('{0} рет алдыңыз', [times])].filter(Boolean).join(' · ')}</Text>
              <Text exact size={14} weight="semibold" tracking={0}>{money(vm.price)}</Text>
            </View>
            {vm.offerActive ? (
              <Pressable testID={`past-rebuy-${vm.pack.offerSlug}`} accessibilityRole="button" accessibilityLabel={`${t('Қайта алу')} · ${vm.name}`} hitSlop={6} scaleTo={0.96}
                onPress={() => router.push({ pathname: '/offer/[slug]', params: { slug: vm.pack.offerSlug } })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: z(6), paddingHorizontal: z(12), paddingVertical: z(9), borderRadius: 999, backgroundColor: c.accentSoft }}>
                <Icon name="gRenew" size={z(16)} color="accentInk" />
                <Text exact size={13} weight="semibold" tracking={0} color="accentInk">{t('Қайта алу')}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      <BigButton testID="packs-empty-cta" tone="soft" title={t('Жаңа ұсыныстарды көру')} onPress={() => router.navigate('/')} />
    </View>
  );
}
