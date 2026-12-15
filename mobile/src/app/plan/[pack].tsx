// Жоспарлау (Figma 16 «P1-A — Жоспарлау · Ай күнтізбесі»): навбар «Күн мен уақыт» → пакет карточкасы (мекенжай · пакеттен 1 бірлік) →
// ай торы (‹ ›, ДС…ЖС; бүгін — жасыл шеңбер, таңдалған — қара дөңгелек, өткен және пакет мерзімінен кейінгі күндер сөнік;
// астындағы түсті нүктелер — басқа жоспарларыңыз: тағам — қызғылт сары, кофе — жасыл, шаштараз — күлгін) →
// «Басқа жоспарларыңыз» → «Ертең, 29 қараша» + жұмыс уақыты, сағат слоттары (өткені / мерзімнен кейінгісі сызылған) →
// «Жоспарлау · 29.11, 13:00». ?move=<orderId> — бұрынғы жоспарды ауыстыру (жаңасы жасалып, ескісі тегін болдырылмайды).
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api';
import { WEEK_KK, WEEK_RU } from '@/catalog/dict';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { actionError, cancelOrder, liveOrder, newKey, placeOrder, usePackBranches, usePacks, useOrders, useRefreshPacks } from '@/packs/api';
import { slotsFor, rangeText, type BranchHours } from '@/packs/hours';
import { ChoicePicker, useOfferChoices } from '@/packs/Choice';
import { Nav, Thumb } from '@/packs/parts';
import { usePinGate } from '@/packs/PinSheet';
import { cap, dayWord, ddmm, hhmm, monthName, monthShort, useNow } from '@/packs/time';
import { usePackVM } from '@/packs/view';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

const KIND_DOT: Record<string, ColorName> = { food: 'orange', coffee: 'green', hair: 'violet' };
const day0 = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

export default function PlanScreen() {
  const { pack: packId, branch: branchParam, move, choice: choiceParam } = useLocalSearchParams<{ pack: string; branch?: string; move?: string; choice?: string }>();
  const { c } = useTheme();
  const { t, lang } = useT();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const packsQ = usePacks();
  const pack = packsQ.data?.find((p) => p.id === packId);
  const vm = usePackVM(pack);
  const choices = useOfferChoices(pack?.offerSlug, choiceParam);
  const brQ = usePackBranches(packId);
  const ordersQ = useOrders();
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const branch = brQ.data?.find((b) => b.id === branchParam) ?? brQ.data?.find((b) => b.open) ?? brQ.data?.[0];
  const hours = (branch?.hours ?? null) as BranchHours;
  const now = useNow();
  const until = pack ? Date.parse(pack.validUntil) : now;
  const today = day0(new Date());
  const [day, setDay] = useState<Date>(() => { const d = new Date(today); d.setDate(d.getDate() + 1); return d; });
  // Ай торы таңдалған күннің айынан басталады (ертең келесі айға түссе — сол ай)
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const plans = useMemo(() => (ordersQ.data ?? []).filter((o) => o.type === 'plan' && liveOrder(o) && o.id !== move).sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!)), [ordersQ.data, move]);
  const dots = useMemo(() => { const m = new Map<number, ColorName[]>(); for (const o of plans) { const k = day0(new Date(o.scheduledAt!)).getTime(); m.set(k, [...(m.get(k) ?? []), KIND_DOT[o.kind ?? 'food'] ?? 'orange']); } return m; }, [plans]);
  const slots = useMemo(() => slotsFor(hours, day, until, now), [hours, day, until, now]);
  const firstOk = slots.find((x) => x.ok)?.time ?? null;
  const sel = time && slots.some((x) => x.ok && x.time === time) ? time : firstOk;
  const at = slots.find((x) => x.time === sel)?.at ?? null;

  // Ай торы: дүйсенбіден басталады
  const cells = useMemo(() => {
    const first = new Date(month); const lead = (first.getDay() + 6) % 7;
    const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array.from({ length: lead }, () => null), ...Array.from({ length: n }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);
  const canPrev = month > new Date(today.getFullYear(), today.getMonth(), 1);
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1).getTime() <= until;

  const submit = () => {
    if (!pack || !at || !branch) return;
    setBusy(true);
    const key = newKey();
    gate(async () => {
      const r = await placeOrder({ packId: pack.id, type: 'plan', branchId: branch.id, scheduledAt: at.toISOString(), idempotencyKey: key, choice: choices.value });
      if (move) await cancelOrder(move).catch(() => undefined); // ауыстыру: ескі жоспар тегін болдырылмайды (2 сағат ережесі)
      haptic.success();
      void refresh();
      router.replace({ pathname: '/ticket/[id]', params: { id: r.order.id, fresh: '1' } });
    }, (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
    { title: t('Бірлікті жұмсау'), pill: vm ? { text: `${vm.name} · ${vm.venueName}`, photo: vm.photo } : undefined, onCancel: () => setBusy(false) });
  };

  const week = lang === 'ru' ? WEEK_RU : WEEK_KK;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top }} testID="plan">
      <Nav title={t('Күн мен уақыт')} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 120 + ins.bottom, gap: 10 }}>
        {vm && pack ? (
          <View style={[s.card, s.row, { backgroundColor: c.surface }]}>
            <Thumb vm={vm} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text size={16} weight="semibold" numberOfLines={1}>{`${vm.name} · ${vm.venueName}`}</Text>
              <Text size={13} color="ink2" numberOfLines={1}>{[branch?.address, t('пакеттен 1 бірлік')].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
        ) : <Skeleton height={72} radius={16} />}

        <ChoicePicker list={choices.list} value={choices.value} onPick={choices.set} />

        <View style={[s.card, { backgroundColor: c.surface, gap: 8 }]}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text size={20} weight="bold">{`${monthName(month.getMonth(), lang)} ${month.getFullYear()}`}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable testID="cal-prev" accessibilityLabel={t('Алдыңғы ай')} disabled={!canPrev} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={[s.navBtn, { backgroundColor: c.fill, opacity: canPrev ? 1 : 0.4 }]}><View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="chev" size={18} /></View></Pressable>
              <Pressable testID="cal-next" accessibilityLabel={t('Келесі ай')} disabled={!canNext} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={[s.navBtn, { backgroundColor: c.fill, opacity: canNext ? 1 : 0.4 }]}><Icon name="chev" size={18} /></Pressable>
            </View>
          </View>
          <View style={s.grid}>
            {week.map((w) => <View key={w} style={s.cell}><Text size={12} weight="semibold" color="ink2">{w}</Text></View>)}
            {cells.map((d, i) => {
              if (!d) return <View key={'e' + i} style={s.cell} />;
              const off = d < today || d.getTime() > until || !slotsFor(hours, d, until, now).some((x) => x.ok);
              const on = d.getTime() === day0(day).getTime();
              const isToday = d.getTime() === today.getTime();
              const ds = dots.get(d.getTime()) ?? [];
              return (
                <Pressable key={d.toISOString()} testID={`day-${d.getDate()}`} disabled={off} accessibilityState={{ selected: on, disabled: off }} accessibilityLabel={dayWord(d, lang, t)}
                  onPress={() => { setDay(d); setTime(null); }} scaleTo={0.9} style={s.cell}>
                  <View style={[s.dayCircle, on ? { backgroundColor: c.ink } : isToday ? { borderWidth: 2, borderColor: c.green } : null]}>
                    <Text size={16} weight={on || isToday ? 'bold' : 'medium'} style={{ color: on ? c.bg : off ? c.ink3 : c.ink, opacity: off && !on ? 0.45 : 1 }}>{d.getDate()}</Text>
                  </View>
                  <View style={s.dots}>{ds.slice(0, 3).map((k, j) => <View key={j} style={[s.dot, { backgroundColor: c[k] }]} />)}</View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {plans.length ? (
          <View style={[s.card, { backgroundColor: c.surface, gap: 10 }]}>
            <Text size={15} weight="semibold">{t('Басқа жоспарларыңыз')}</Text>
            {plans.slice(0, 5).map((o) => {
              const d = new Date(o.scheduledAt!);
              const k = KIND_DOT[o.kind ?? 'food'] ?? 'orange';
              return (
                <View key={o.id} style={s.row}>
                  <View style={[s.dateBox, { backgroundColor: c.fill }]}>
                    <Text size={16} weight="bold">{d.getDate()}</Text>
                    <Text size={10} weight="semibold" color="ink2">{monthShort(d.getMonth(), lang)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text size={14} weight="semibold" numberOfLines={1}>{[(o.title ?? '').split(' · ')[0], o.venue].filter(Boolean).join(' · ')}</Text>
                    <Text size={12} color="ink2">{hhmm(d)}</Text>
                  </View>
                  <View style={{ width: 4, height: 28, borderRadius: 2, backgroundColor: c[k] }} />
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={[s.card, { backgroundColor: c.surface, gap: 12 }]} testID="plan-slots">
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text size={18} weight="bold">{`${cap(dayWord(day, lang, t))}${dayWord(day, lang, t).match(/^\d/) ? '' : `, ${day.getDate()} ${monthName(day.getMonth(), lang).toLowerCase()}`}`}</Text>
            <Text size={13} color="ink2">{rangeText(hours, day) ?? t('Жабық')}</Text>
          </View>
          {slots.length ? (
            <View style={s.slots}>
              {slots.map((x) => {
                const on = x.time === sel;
                return (
                  <Pressable key={x.time} testID={`slot-${x.time}`} disabled={!x.ok} onPress={() => setTime(x.time)} scaleTo={0.95} style={[s.slot, on ? { backgroundColor: c.ink } : null]}>
                    <Text size={16} weight={on ? 'bold' : 'medium'} style={{ color: on ? c.bg : x.ok ? c.ink : c.ink3, textDecorationLine: x.ok ? 'none' : 'line-through' }}>{x.time}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : <Text size={14} color="ink2">{t('Бұл күні мекеме жұмыс істемейді')}</Text>}
        </View>
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 12) + 22, backgroundColor: c.bg }]}>
        <Pressable testID="plan-submit" disabled={!at || busy} onPress={submit} style={[s.btn, { backgroundColor: c.ink, opacity: !at ? 0.45 : 1 }]}>
          <Text size={17} weight="semibold" style={{ color: c.bg }}>{busy ? t('Жіберілуде…') : at ? `${move ? t('Ауыстыру') : vm?.kind === 'hair' ? t('Жазылу') : t('Жоспарлау')} · ${ddmm(at)}, ${hhmm(at)}` : t('Уақытты таңдаңыз')}</Text>
        </Pressable>
      </View>
      {pinSheet}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  navBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 50, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 3, height: 5, marginTop: 1 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  dateBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  slots: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  slot: { width: '25%', height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 12, paddingHorizontal: 16 },
  btn: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
