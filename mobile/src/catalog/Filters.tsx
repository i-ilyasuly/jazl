// Сүзгі/сұрыптау элементтері (Figma 02-3 «Дүкен» чиптері, 14-B чиптері, 14-E «Сұрыптау парағы»):
// • Chip: 35 биік, бұрыш 20, шегініс 16, мәтін 14 Medium; таңдалғаны — ink фон. Басу аймағы 44 (hitSlop).
// • ChipRow: көлденең сырғиды, экран жиегіне дейін.
// • SortSheet: радио тізім (таңдалғаны — жасыл ✓), «Көрсету · N ұсыныс» — нәтиже саны батырмада бірден көрінеді.
//   Басты бетте (hints) әр нұсқаның астында қысқа түсіндірме (Патша 2026-12-11: «Арзан мен Тиімдінің айырмасы бар ма?» — бар:
//   бірі баға, бірі жеңілдік). Іздеудегі парақ бұрынғыша (Figma 14-E).
// Duet 13 (Іздеу, 834:7706): SearchChip — түпнұсқа чип Duet түсінде (36, бұрыш 18, 13 Semi Bold; таңдалғаны — ink фон + сұрыптау белгісі);
//   SortFilterSheet — «Сұрыптау және сүзгі» парағы v1-a (834:8307): тәсіл капсулалары, «Қазір ашық / Тек жеңілдікпен / Жеткізу бар»
//   ауыстырғыштары, «Қашықтық» 500 м · 1 км · 3 км · Қала, «N ұсынысты көрсету». Барлық өлшем Figma × k.
import { useContext, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { currentLang, translate, useT, type Lang } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { sc } from '@/ui/scale';
import { Text, TextScale } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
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
  rating: { chip: 'Рейтингі жоғары', sheet: 'Рейтингі жоғары' },
};

/** Нұсқа астындағы түсіндірме — «Бағасы төмен» мен «Үнемі көп» шатаспасын */
export const SORT_HINT: Record<SortKey, string> = {
  relevance: 'Ең сәйкесі алдымен',
  near: 'Ең жақын мекемелер алдымен',
  cheap: 'Пакет бағасы ең арзаны алдымен',
  best: 'Жеңілдігі ең үлкені алдымен',
  new: 'Соңғы қосылғандар алдымен',
  rating: 'Ең жоғары бағаланғандар алдымен',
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

/** Іздеу чипі (Duet 13 түпнұсқа): биіктігі 36, бұрыш 18, шегініс 9/14, аралық 6; мәтін 13 Semi Bold. Таңдалғаны — ink фон + elevated мәтін
 *  (сұрыптауда — 16-лық сұрыптау белгісі), қалғаны — elevated + 1 px line жиек. */
// Таңдалғанда жиек жоқ (Figma: «Сәйкестігі» 117, келесі чип x=141) — биіктік тұрақты, сондықтан жол секірмейді
export function SearchChip({ label, on, onPress, icon, testID, role = 'radio' }: { label: string; on: boolean; onPress: () => void; icon?: IconName; testID?: string; role?: 'radio' | 'button' }) {
  const { c } = useTheme();
  const k = useContext(TextScale);
  return (
    <Pressable testID={testID} accessibilityRole={role} aria-checked={role === 'radio' ? on : undefined} aria-selected={on} feedback="selection" hitSlop={{ top: 4, bottom: 4 }} onPress={onPress}
      style={[s.sChip, { height: sc(36, k), borderRadius: sc(18, k), paddingHorizontal: sc(14, k), gap: sc(6, k), backgroundColor: on ? c.ink : c.elevated, borderColor: c.line }, on ? { borderWidth: 0 } : null]}>
      {icon ? <Icon name={icon} size={sc(16, k)} color={on ? 'elevated' : 'ink'} strokePx={1.33} /> : null}
      <Text exact size={13} weight="semibold" color={on ? 'elevated' : 'ink'} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** Іздеудің қосымша сүзгісі (Duet 13 v1-a парағы). dist — км (0 = «Қала», шектеусіз). */
export type SearchFilter = { open: boolean; deal: boolean; courier: boolean; dist: number };
export const NO_FILTER: SearchFilter = { open: false, deal: false, courier: false, dist: 0 };
export const DEAL_MIN = 20; // «Тек жеңілдікпен»: −20% және көп
const DISTS: { v: number; label: string }[] = [{ v: 0.5, label: '500 м' }, { v: 1, label: '1 км' }, { v: 3, label: '3 км' }, { v: 0, label: 'Қала' }];
/** «1 км» / «1 km» — тілге қарай (сөздіктен) */
export const distLabel = (v: number, lang: Lang = currentLang()) => { const l = DISTS.find((d) => d.v === v)?.label; return l ? translate(lang, l) : `${v} ${translate(lang, 'км')}`; };

export function SortFilterSheet({ open, onClose, keys, sort, filter, onApply, countFor, stats }: {
  open: boolean; onClose: () => void; keys: SortKey[]; sort: SortKey; filter: SearchFilter;
  onApply: (sort: SortKey, filter: SearchFilter) => void;
  /** Таңдау бойынша нәтиже саны — батырмада («9 ұсынысты көрсету») */
  countFor: (sort: SortKey, filter: SearchFilter) => number;
  /** Ауыстырғыш астындағы сандар: қазір ашық мекемелер, жеткізуі бар мекемелер */
  stats: { open: number; courier: number };
}) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const k = useContext(TextScale);
  const z = (n: number) => sc(n, k);
  const [pk, setPk] = useState(sort);
  const [pf, setPf] = useState(filter);
  const [shown, setShown] = useState(open);
  if (open !== shown) { setShown(open); if (open) { setPk(sort); setPf(filter); } } // ашылған сайын ағымдағы таңдаудан
  const sortName = (key: SortKey) => (key === 'cheap' ? t('Арзан') : t(SORT_LABEL[key].chip));
  const toggles: { key: 'open' | 'deal' | 'courier'; title: string; sub: string }[] = [
    { key: 'open', title: t('Қазір ашық'), sub: tt('{0} мекеме', [stats.open]) },
    { key: 'deal', title: t('Тек жеңілдікпен'), sub: tt('−{0}% және көп', [DEAL_MIN]) },
    { key: 'courier', title: t('Жеткізу бар'), sub: stats.courier ? tt('тек {0} мекемеде', [stats.courier]) : t('Әзірге жоқ') },
  ];
  const cap = (txt: string) => <Text type="micro" color="ink3" accessibilityRole="header">{txt.toLocaleUpperCase()}</Text>;
  return (
    <Sheet open={open} onClose={onClose} bg="elevated">
      <View style={{ gap: z(16), marginTop: 2 }} testID="sort-sheet">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text type="h2" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>{t('Сұрыптау және сүзгі')}</Text>
          <Pressable testID="sort-reset" hitSlop={10} onPress={() => { setPk('relevance'); setPf(NO_FILTER); }}><Text type="bodyStrong" color="accentInk">{t('Тазалау')}</Text></Pressable>
        </View>
        {cap(t('Сұрыптау'))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: z(8) }} accessibilityRole="radiogroup">
          {keys.map((key) => {
            const on = key === pk;
            return (
              <Pressable key={key} testID={`sort-${key}`} accessibilityRole="radio" aria-checked={on} feedback="selection" scaleTo={0.97} onPress={() => setPk(key)}
                style={[s.method, { height: z(44), paddingHorizontal: z(14), backgroundColor: on ? c.ink : c.dBg, borderColor: c.line }, on ? { borderWidth: 0 } : null]}>
                <Text type="body" color={on ? 'dBg' : 'ink'} numberOfLines={1}>{sortName(key)}</Text>
              </Pressable>
            );
          })}
        </View>
        {cap(t('Сүзгі'))}
        <View>
          {toggles.map((x) => (
            <View key={x.key} style={[s.tRow, { paddingVertical: z(10), gap: z(12) }]}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text type="body">{x.title}</Text>
                <Text type="caption" color="ink3">{x.sub}</Text>
              </View>
              <Toggle testID={`filter-${x.key}`} label={x.title} value={pf[x.key]} onChange={(v) => setPf({ ...pf, [x.key]: v })} />
            </View>
          ))}
        </View>
        {cap(t('Қашықтық'))}
        {/* Figma-да жол биіктігі 45 (таңдалғанның 1,5 жиегі есептеледі), батырмалар 42 — астындағы батырмаға дейінгі аралық сол бойынша */}
        <View style={{ flexDirection: 'row', gap: z(8), height: z(45), alignItems: 'flex-start' }} accessibilityRole="radiogroup">
          {DISTS.map((d) => {
            const on = pf.dist === d.v;
            return (
              <Pressable key={d.label} testID={`dist-${d.v}`} accessibilityRole="radio" aria-checked={on} feedback="selection" scaleTo={0.97} onPress={() => setPf({ ...pf, dist: d.v })}
                style={[s.seg, { height: z(42), borderRadius: z(12), backgroundColor: on ? c.accentSoft : c.dSurface, borderColor: on ? c.accent : 'transparent' }]}>
                <Text type="bodyStrong" color={on ? 'accentInk' : 'ink'} numberOfLines={1}>{t(d.label)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Button title={tt('{0} ұсынысты көрсету', [countFor(pk, pf)])} onPress={() => { onApply(pk, pf); onClose(); }} testID="sort-apply" />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  sChip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  method: { borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tRow: { flexDirection: 'row', alignItems: 'center' },
  seg: { flex: 1, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 35, borderRadius: 20, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  list: { borderRadius: 16, paddingHorizontal: 16 },
  row: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowHint: { minHeight: 64, paddingVertical: 11 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
  radioOn: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
