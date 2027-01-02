// Duet 2 · 30 v3-q «Қаланы таңдаңыз» (Figma 916:7050, түнгі 916:7088 ішінде): $bg парақ, бұрышы 28, шегініс 20, төменде 40.
// «Қаланы таңдаңыз» 22 bold → «Ұсыныстарды осы қала бойынша көрсетеміз…» 14/20 ink2 → іздеу (surface, r14, 14×12, лупа 18, 15 ink3)
// → қалалар (жол 4×13: атауы 16 semibold + «48 мекеме» 13 ink2; таңдалғаны — 24 accent дөңгелек ішінде құсбелгі 14, қалғаны — 2px line шеңбер)
// → «Дайын». Әлі ашылмаған қала «Жуырда» деп сұр тұрады, таңдалмайды (бэкендте тек Қарағанды ашық).
import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';

import { useCatalog } from '@/catalog/api';
import { norm } from '@/catalog/model';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { CITIES, cityKey, isCityOpen } from '@/onboarding/cities';
import { BigButton } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Sheet } from '@/ui/layout/Sheet';
import { Text } from '@/ui/primitives/Text';

export function CityPick({ open, value, onClose, onDone }: { open: boolean; value: string; onClose: () => void; onDone: (key: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} bg="dBg" corner={28} padX={20}>
      {open ? <CityBody value={value} onDone={onDone} /> : null}
    </Sheet>
  );
}

export function CityBody({ value, onDone }: { value: string; onDone: (key: string) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const cat = useCatalog();
  const [pick, setPick] = useState(() => cityKey(value));
  const [q, setQ] = useState('');
  const count = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of cat.data?.venues ?? []) { const ck = cityKey(v.city); m.set(ck, (m.get(ck) ?? 0) + 1); }
    return m;
  }, [cat.data]);
  const list = CITIES.filter((x) => !q.trim() || norm(t(x.label)).includes(norm(q).trim()) || norm(x.label).includes(norm(q).trim()));
  return (
    <View style={{ gap: z(14), paddingBottom: z(20) }} testID="city-pick">
      <Text exact size={22} weight="bold" tracking={0} accessibilityRole="header">{t('Қаланы таңдаңыз')}</Text>
      <Text exact size={14} lineHeight={20} tracking={0} color="ink2">{t('Ұсыныстарды осы қала бойынша көрсетеміз. Орныңызды кейін де қоса аласыз.')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(10), paddingHorizontal: z(14), height: z(44), borderRadius: z(14), backgroundColor: c.dSurface }}>
        <Icon name="search" size={z(18)} color="ink3" />
        <TextInput testID="city-search" value={q} onChangeText={setQ} placeholder={t('Қала іздеу')} placeholderTextColor={c.ink3} autoCorrect={false}
          style={{ flex: 1, padding: 0, fontFamily: fonts.regular, fontSize: z(15), color: c.ink }} />
      </View>
      <View accessibilityRole="radiogroup">
        {list.map((x) => {
          const open = isCityOpen(x.key, cat.data?.venues);
          const on = open && pick === x.key;
          const n = count.get(x.key) ?? 0;
          return (
            <Pressable key={x.key} testID={`city-pick-${x.key}`} disabled={!open} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !open }} scaleTo={0.99}
              onPress={() => { haptic.selection(); setPick(x.key); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), paddingHorizontal: z(4), paddingVertical: z(13) }}>
              <View style={{ flex: 1, gap: z(2) }}>
                <Text exact size={16} weight="semibold" tracking={0} color={open ? 'ink' : 'ink2'}>{t(x.label)}</Text>
                <Text exact size={13} tracking={0} color={open ? 'ink2' : 'ink3'}>{open ? tt('{0} мекеме', [n]) : t('Жуырда')}</Text>
              </View>
              {on ? (
                <View style={{ width: z(24), height: z(24), borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="checkBold" size={z(14)} color="dOnAccent" />
                </View>
              ) : open ? <View style={{ width: z(24), height: z(24), borderRadius: 999, borderWidth: 2, borderColor: c.line }} /> : null}
            </Pressable>
          );
        })}
      </View>
      <BigButton testID="city-done" title={t('Дайын')} onPress={() => onDone(pick)} />
    </View>
  );
}
