// Сүзгі/сұрыптау элементтері (Figma 02-3 «Дүкен» чиптері, 14-B чиптері, 14-E «Сұрыптау парағы»):
// • Chip: 35 биік, бұрыш 20, шегініс 16, мәтін 14 Medium; таңдалғаны — ink фон. Басу аймағы 44 (hitSlop).
// • ChipRow: көлденең сырғиды, экран жиегіне дейін.
// • SortSheet: радио тізім (таңдалғаны — жасыл ✓), «Көрсету · N ұсыныс» — нәтиже саны батырмада бірден көрінеді.
//   Басты бетте (hints) әр нұсқаның астында қысқа түсіндірме (Патша 2026-12-11: «Арзан мен Тиімдінің айырмасы бар ма?» — бар:
//   бірі баға, бірі жеңілдік). Іздеудегі парақ бұрынғыша (Figma 14-E).
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import type { SortKey } from './model';

// outline — ақ беттегі чип (D шешімі, Патша 2026-12-14): ақ + жұқа жиек line (таңдалғанда — ink).
export function FilterChip({ label, on, onPress, icon, testID, outline }: { label: string; on: boolean; onPress: () => void; icon?: IconName; testID?: string; outline?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="radio" aria-checked={on} aria-selected={on} feedback="selection" hitSlop={{ top: 5, bottom: 5 }} onPress={onPress}
      style={[s.chip, { backgroundColor: on ? c.ink : c.surface }, outline ? { borderWidth: 1, borderColor: on ? c.ink : c.line } : null]}>
      {icon ? <Icon name={icon} size={16} color={on ? 'bg' : 'ink'} /> : null}
      <Text size={14} weight={on ? 'semibold' : 'medium'} style={{ color: on ? c.bg : c.ink }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel={label}
      style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {children}
    </ScrollView>
  );
}

export const SORT_LABEL: Record<SortKey, { chip: string; sheet: string }> = {
  relevance: { chip: 'Сәйкестігі', sheet: 'Сәйкестігі бойынша' },
  near: { chip: 'Жақын', sheet: 'Қашықтық бойынша' },
  cheap: { chip: 'Бағасы төмен', sheet: 'Бағасы төмен' },
  best: { chip: 'Үнемі көп', sheet: 'Үнемі көп' },
  new: { chip: 'Жаңа', sheet: 'Жаңа ұсыныстар' },
};

/** Нұсқа астындағы түсіндірме — «Бағасы төмен» мен «Үнемі көп» шатаспасын */
export const SORT_HINT: Record<SortKey, string> = {
  relevance: 'Ең сәйкесі алдымен',
  near: 'Ең жақын мекемелер алдымен',
  cheap: 'Пакет бағасы ең арзаны алдымен',
  best: 'Жеңілдігі ең үлкені алдымен',
  new: 'Соңғы қосылғандар алдымен',
};

export function SortSheet({ open, onClose, keys, value, onApply, countFor, hints }: {
  open: boolean; onClose: () => void; keys: SortKey[]; value: SortKey; onApply: (k: SortKey) => void; countFor: (k: SortKey) => number;
  /** Нұсқа астында түсіндірме (басты бет); іздеуде — жоқ (Figma 14-E) */
  hints?: boolean;
}) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const [pick, setPick] = useState(value);
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) setPick(value); } // ашылған сайын ағымдағы таңдаудан басталады
  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ paddingHorizontal: 16, gap: 14 }} testID="sort-sheet">
        <Text size={22} weight="bold" accessibilityRole="header">{t('Сұрыптау')}</Text>
        <View style={[s.list, { backgroundColor: c.surface }]} accessibilityRole="radiogroup">
          {keys.map((k, i) => {
            const on = k === pick;
            return (
              <Pressable key={k} testID={`sort-${k}`} accessibilityRole="radio" aria-checked={on} feedback="selection" scaleTo={1} onPress={() => setPick(k)}
                style={[s.row, hints ? s.rowHint : null, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : null]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text size={16} weight={on ? 'semibold' : 'regular'}>{t(SORT_LABEL[k].sheet)}</Text>
                  {hints ? <Text size={13} color="ink2">{t(SORT_HINT[k])}</Text> : null}
                </View>
                {on ? (
                  <View style={[s.radioOn, { backgroundColor: c.greenInk }]}><Icon name="check" size={14} color="onAccent" /></View>
                ) : <View style={[s.radio, { borderColor: c.radio }]} />}
              </Pressable>
            );
          })}
        </View>
        <Button title={tt('Көрсету · {0} ұсыныс', [countFor(pick)])} onPress={() => { onApply(pick); onClose(); }} testID="sort-apply" />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  chip: { height: 35, borderRadius: 20, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  list: { borderRadius: 16, paddingHorizontal: 16 },
  row: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowHint: { minHeight: 64, paddingVertical: 11 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
  radioOn: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
