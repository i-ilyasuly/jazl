// Филиал жолы мен таңдау парағы — «Тапсырыс» пен «Қашан аласыз?» беттеріне ортақ (Duet 27-блок, 14 «Тапсырыс», Figma 834:9194):
// жол — surface 16, шегініс 12, белгі 40 (accentSoft, бұрышы 12), Body strong мекенжай + Caption күйі; оң жақта «Ауыстыру» (филиал біреу болса — жоқ).
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { distanceKm, fmtKm, timeOpenText, timeUntilText } from '@/catalog/model';
import { useT } from '@/i18n';
import { useLocation } from '@/location/LocationProvider';
import { Radio } from '@/profile/sheets';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';
import type { Branch } from './api';

export type BranchAt = { b: Branch; km: number | null };

/** Филиалдар қашықтығымен. openFirst — «қазір» тапсырысына: алдымен ашығы; жоспарға — тек қашықтығы бойынша (қазір жабық болса да таңдауға болады) */
export function useBranchList(list: Branch[] | undefined, openFirst: boolean): BranchAt[] {
  const { coords } = useLocation();
  return useMemo(() => (list ?? []).map((b) => ({ b, km: coords && b.lat != null && b.lng != null ? distanceKm(coords, { lat: b.lat, lng: b.lng }) : null }))
    .sort((a, b) => (openFirst ? Number(b.b.open) - Number(a.b.open) : 0) || (a.km ?? 1e9) - (b.km ?? 1e9)), [list, coords, openFirst]);
}

export function BranchPick({ list, cur, onPick, status = true, testID }: { list: BranchAt[]; cur: BranchAt; onPick: (id: string) => void; /** «Ашық · 22:00-ге дейін» — жоспарға қатысы жоқ */ status?: boolean; testID: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const [open, setOpen] = useState(false);
  const many = list.length > 1;
  return (
    <>
      <Pressable testID={testID} onPress={many ? () => setOpen(true) : undefined} scaleTo={many ? 0.99 : 1} accessibilityRole={many ? 'button' : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), padding: z(12), borderRadius: z(16), backgroundColor: c.dSurface }}>
        <View style={{ width: z(40), height: z(40), borderRadius: z(12), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="gPin20" size={z(20)} color="accentInk" strokePx={1.67 * k} />
        </View>
        <View style={{ flex: 1, gap: z(2) }}>
          <Text type="bodyStrong" numberOfLines={1}>{cur.b.address}</Text>
          <BranchMeta x={cur} status={status} />
        </View>
        {many ? <Text type="caption" color="accentInk">{`${t('Ауыстыру|ctx:branch')} ›`}</Text> : null}
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} padX={16}>
        <Text type="h2" accessibilityRole="header">{t('Филиалды таңдаңыз')}</Text>
        <View style={{ borderRadius: z(24), backgroundColor: c.dSurface, overflow: 'hidden' }} accessibilityRole="radiogroup">
          {list.map((x, i) => (
            <Pressable key={x.b.id} testID={`branch-${x.b.id}`} accessibilityRole="radio" accessibilityState={{ selected: x.b.id === cur.b.id }} onPress={() => { onPick(x.b.id); setOpen(false); }} scaleTo={0.99}
              style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingVertical: z(14), paddingHorizontal: z(16), borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <View style={{ flex: 1, gap: z(2) }}><Text type="bodyStrong" numberOfLines={1}>{x.b.address}</Text><BranchMeta x={x} status={status} /></View>
              <Radio on={x.b.id === cur.b.id} />
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}

/** Caption — «Ашық» success / «Жабық» dDanger, қалғаны ink2: «Ашық · 22:00-ге дейін · 1,2 км». Жоспарда — тек қашықтығы */
function BranchMeta({ x: { b, km }, status }: { x: BranchAt; status: boolean }) {
  const { t, lang } = useT();
  const dist = km != null ? fmtKm(km) : null;
  if (!status) return dist ? <Text type="caption" color="ink2" numberOfLines={1}>{dist}</Text> : null;
  const rest = [b.until ? (b.open ? timeUntilText(b.until, lang) : timeOpenText(b.until, lang)) : null, dist].filter(Boolean).join(' · ');
  return (
    <Text type="caption" color="ink2" numberOfLines={1}>
      <Text type="caption" color={b.open ? 'success' : 'dDanger'}>{b.open ? t('Ашық') : t('Жабық')}</Text>
      {rest ? ` · ${rest}` : ''}
    </Text>
  );
}
