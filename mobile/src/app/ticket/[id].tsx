// Тапсырыс билеті және жоспар (Figma 16):
// • O3-A «Тапсырыс жіберілді · Билет»: жасыл белгі, «Тапсырыс №12 · мекеме · мекенжай», қара карточкада 4 таңбалы код (басып көшіріледі),
//   мәртебе шкаласы Жіберілді → Қабылданды → Дайын (сервер: sent / accepted / ready; 5 с сайын жаңарады), уақыты / төлем / қалды,
//   «Дайын болғанда хабарлаймыз», «Мекеме беті» + «Жабу». O4 «Тапсырыс дайын» — шкала толық жасыл.
// • P2 «Жоспарланды»: күлгін күнтізбе белгісі, қара карточкада күн мен уақыт (64), мекеме / филиал / пакеттен / мәртебе «Расталды»,
//   2 сағат ережесі, «Бас тарту» + «Ауыстыру». P3 — бас тарту парағы (2 сағаттан көп қалса тегін — жасыл белгі, аз қалса — сары ескерту).
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { ApiError } from '@/api';
import { useT } from '@/i18n';
import { haptic } from '@/lib/haptics';
import { useSensitive } from '@/lib/sensitive';
import { actionError, cancelOrder, useOrders, usePacks, useRefreshPacks } from '@/packs/api';
import { usePinGate } from '@/packs/PinSheet';
import { cap, dayWord, hhmm, useNow } from '@/packs/time';
import { useTheme } from '@/theme/ThemeProvider';
import { HoldButton } from '@/ui/HoldButton';
import { Skeleton, useToast } from '@/ui/Feedback';
import { Breath } from '@/ui/Breath';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';

const FREE_MS = 2 * 3600_000;

export default function TicketScreen() {
  useSensitive('ticket'); // H5 · P3: тапсырыс коды
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const { t, tt, lang } = useT();
  const reduce = useReducedMotion();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const ordersQ = useOrders();
  const packsQ = usePacks();
  const refresh = useRefreshPacks();
  const { gate, sheet: pinSheet } = usePinGate();
  const [ask, setAsk] = useState(false);
  const now = useNow(30_000);
  const [busy, setBusy] = useState(false);
  const o = ordersQ.data?.find((x) => x.id === id);
  const pack = packsQ.data?.find((p) => p.id === o?.packId);
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/packs'); };

  if (!o) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: ins.top + 60, paddingHorizontal: 16, gap: 12 }} testID="ticket-loading">
        <Skeleton height={84} width={84} radius={42} style={{ alignSelf: 'center' }} /><Skeleton height={34} /><Skeleton height={150} radius={20} />
      </View>
    );
  }

  const title = (lang === 'ru' && o.titleRu ? o.titleRu : (o.title ?? '')).split(' · ')[0];
  const left = pack ? `${pack.unitsLeft} / ${pack.unitsTotal}` : '—';
  const doCancel = () => {
    setBusy(true);
    gate(async () => { await cancelOrder(o.id); setAsk(false); setBusy(false); haptic.success(); toast(t('Бас тартылды — бірлік пакетке қайтты')); await refresh(); close(); },
      (e) => { setBusy(false); haptic.error(); toast(t(actionError(e instanceof ApiError ? e.code : undefined)), 'error'); },
      { title: t('Тапсырыстан бас тарту'), onCancel: () => setBusy(false) });
  };

  if (o.type === 'plan') {
    const at = new Date(o.scheduledAt!);
    const free = at.getTime() - now >= FREE_MS;
    const ended = !['sent', 'accepted', 'ready'].includes(o.status);
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }} testID="ticket-plan">
        <ScrollView contentContainerStyle={{ paddingTop: ins.top + 56, paddingHorizontal: 12, paddingBottom: 120 + ins.bottom, gap: 14 }}>
          <View style={[s.badge, { backgroundColor: c.violetSoft }]}><Icon name="calendar" size={30} color="violet" /></View>
          <Text size={30} weight="bold" align="center" accessibilityRole="header">{o.status === 'cancelled' ? t('Бас тартылды') : o.status === 'done' ? t('Орындалды') : o.kind === 'hair' ? t('Жазылдыңыз') : t('Жоспарланды')}</Text>
          <Text size={14} color="ink2" align="center">{o.kind === 'hair' ? t('Шебер сізді дәл осы уақытта күтеді') : t('Мекеме дәл осы уақытқа дайындап қояды')}</Text>
          <View style={[s.dark, { backgroundColor: '#121211' }]}>
            <Text size={16} weight="medium" style={{ color: 'rgba(255,255,255,0.85)' }}>{cap(dayWord(at, lang, t))}{/^\d/.test(dayWord(at, lang, t)) ? '' : `, ${at.getDate()}.${String(at.getMonth() + 1).padStart(2, '0')}`}</Text>
            <Text size={64} weight="bold" lineHeight={72} style={{ color: '#FFFFFF' }}>{hhmm(at)}</Text>
          </View>
          <View style={[s.card, { backgroundColor: c.surface }]}>
            <KV k={t('Мекеме')} v={o.venue ?? ''} />
            <KV k={t('Филиал')} v={o.address ?? ''} />
            <KV k={t('Пакеттен')} v={`${t('1 бірлік')} · ${title}`} />
            <KV k={t('Мәртебе')} v={o.status === 'cancelled' ? t('Бас тартылды') : o.status === 'done' ? t('Орындалды') : t('Расталды')} tone={o.status === 'cancelled' ? 'red' : 'greenInk'} />
          </View>
          {!ended ? (
            <View style={s.note}>
              <Icon name="info" size={16} color="ink3" />
              <Text size={13} color="ink2" style={{ flex: 1 }}>{t('2 сағат қалғанға дейін тегін ауыстыруға не бас тартуға болады, кейін бірлік жұмсалады.')}</Text>
            </View>
          ) : null}
        </ScrollView>
        <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 12) + 22, backgroundColor: c.bg }]}>
          {ended ? (
            <Pressable onPress={close} style={[s.btn, { flex: 1, backgroundColor: c.ink }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{t('Жабу')}</Text></Pressable>
          ) : (
            <>
              <Pressable testID="plan-cancel" onPress={() => setAsk(true)} style={[s.btn, { flex: 1, backgroundColor: c.surface }]}><Text size={17} weight="semibold" style={{ color: c.dangerText }}>{t('Бас тарту')}</Text></Pressable>
              <Pressable testID="plan-move" disabled={!free} onPress={() => router.push({ pathname: '/plan/[pack]', params: { pack: o.packId, branch: o.branchId, move: o.id } })} style={[s.btn, { flex: 1, backgroundColor: c.ink, opacity: free ? 1 : 0.45 }]}>
                <Text size={17} weight="semibold" style={{ color: c.bg }}>{t('Ауыстыру')}</Text>
              </Pressable>
            </>
          )}
        </View>
        <Sheet open={ask} onClose={() => { if (!busy) setAsk(false); }}>
          <View style={{ paddingHorizontal: 16, gap: 12, alignItems: 'center' }} testID="cancel-sheet">
            <View style={[s.warnIc, { backgroundColor: c.redSoft }]}><Icon name="warn" size={28} color="red" /></View>
            <Text size={24} weight="bold" align="center">{t('Жоспардан бас тарту?')}</Text>
            <Text size={14} color="ink2" align="center">{t('Жоспарға 2 сағат қалғанға дейін тегін бас тарта аласыз. Кейін немесе келмесеңіз, пакеттен бір бірлік жұмсалады.')}</Text>
            <View style={[s.tag, { backgroundColor: free ? c.greenSoft : c.yellowSoft }]}>
              <Icon name={free ? 'check' : 'warn'} size={16} color={free ? 'greenInk' : 'yellowInk'} />
              <Text size={13} weight="semibold" color={free ? 'greenInk' : 'yellowInk'}>{free ? t('Қазір тегін: жоспарға 2 сағаттан артық бар') : t('2 сағаттан аз қалды — тегін бас тарту мүмкін емес')}</Text>
            </View>
            <HoldButton testID="cancel-yes" title={t('Ұстап тұрып бас тарту')} confirmedTitle={t('Бас тартылуда…')} disabled={!free} busy={busy} onConfirm={doCancel} style={{ alignSelf: 'stretch' }} />
            <Pressable onPress={() => setAsk(false)} style={[s.btn, { alignSelf: 'stretch', backgroundColor: c.surface }]}><Text size={17} weight="semibold">{t('Жоқ')}</Text></Pressable>
          </View>
        </Sheet>
        {pinSheet}
      </View>
    );
  }

  // Тапсырыс (қазір)
  const step = o.status === 'ready' || o.status === 'done' ? 3 : o.status === 'accepted' ? 2 : 1;
  const ready = step === 3;
  const failed = o.status === 'cancelled' || o.status === 'failed' || o.status === 'missed';
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }} testID="ticket-order">
      <ScrollView contentContainerStyle={{ paddingTop: ins.top + 56, paddingHorizontal: 12, paddingBottom: 120 + ins.bottom, gap: 14 }}>
        <View style={[s.badge, { backgroundColor: failed ? c.redSoft : c.green }]}>
          {failed ? <Icon name="alert" size={36} color="red" /> : <Svg width={40} height={40} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>}
        </View>
        <Text size={30} weight="bold" align="center" accessibilityRole="header" accessibilityLiveRegion="polite">{failed ? (o.status === 'cancelled' ? t('Бас тартылды') : t('Тапсырыс мекемеге жетпеді')) : ready ? t('Тапсырыс дайын') : t('Тапсырыс жіберілді')}</Text>
        <Text size={14} color="ink2" align="center" selectable>{[tt('Тапсырыс №{0}', [o.no]), o.venue, o.address].filter(Boolean).join(' · ')}</Text>
        {failed ? (
          <View style={[s.card, { backgroundColor: c.surface }]}><Text size={15}>{t('Бірлік пакетке бірден қайтарылды — ештеңе жоғалтпадыңыз. Жоспарлап көріңіз не мекемеге барып, QR-ды сканерлеңіз.')}</Text></View>
        ) : (
          <>
            <Breath on={!ready}>
              <Pressable testID="ticket-code" accessibilityLabel={tt('Код {0}. Басып көшіріңіз', [o.code.split('').join(' ')])} onPress={() => { void Clipboard.setStringAsync(o.code); toast(t('Код көшірілді')); }} scaleTo={0.98} style={[s.dark, { backgroundColor: '#121211' }]}>
                <Text size={14} weight="semibold" style={{ color: 'rgba(255,255,255,0.85)' }}>{t('Кассирге айтатын код')}</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {o.code.split('').map((d, i) => <Animated.View key={i} entering={reduce ? undefined : FadeInDown.delay(120 + i * 60).duration(260)} style={s.digit}><Text size={44} weight="bold" style={{ color: '#121211' }}>{d}</Text></Animated.View>)}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="copy" size={16} color="onAccent" /><Text size={13} weight="medium" style={{ color: 'rgba(255,255,255,0.85)' }}>{t('Басып көшіру')}</Text></View>
              </Pressable>
            </Breath>
            <View style={[s.card, { backgroundColor: c.surface, gap: 8 }]} accessibilityLabel={ready ? t('Дайын') : step === 2 ? t('Қабылданды') : t('Жіберілді')}>
              <View style={{ flexDirection: 'row', gap: 6 }}>{[1, 2, 3].map((k) => <View key={k} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: k <= step ? c.green : c.track }} />)}</View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                {[t('Жіберілді'), t('Қабылданды'), t('Дайын')].map((x, k) => <Text key={x} size={13} weight={k + 1 === step ? 'semibold' : 'regular'} color={k + 1 <= step ? 'ink' : 'ink3'}>{x}</Text>)}
              </View>
            </View>
            <View style={[s.card, { backgroundColor: c.surface }]}>
              <KV k={t('Уақыты')} v={ready ? t('Дайын — алып кетіңіз') : t('Қазір · ≈15 мин')} />
              <KV k={t('Төлем')} v={t('пакеттен 1 бірлік')} />
              <KV k={t('Пакетте қалды')} v={left} />
            </View>
            {!ready ? <View style={[s.note, { justifyContent: 'center' }]}><Icon name="bell" size={16} color="ink3" /><Text size={13} color="ink2">{t('Дайын болғанда хабарлаймыз')}</Text></View> : null}
          </>
        )}
      </ScrollView>
      <View style={[s.bottom, { paddingBottom: Math.max(ins.bottom, 12) + 22, backgroundColor: c.bg }]}>
        {o.venueSlug ? <Pressable onPress={() => router.push({ pathname: '/venue/[slug]', params: { slug: o.venueSlug! } })} style={[s.btn, { backgroundColor: c.surface, paddingHorizontal: 20 }]}><Text size={17} weight="semibold">{t('Мекеме беті')}</Text></Pressable> : null}
        <Pressable testID="ticket-close" onPress={close} style={[s.btn, { flex: 1, backgroundColor: c.ink }]}><Text size={17} weight="semibold" style={{ color: c.bg }}>{t('Жабу')}</Text></Pressable>
      </View>
      {pinSheet}
    </View>
  );
}

function KV({ k, v, tone }: { k: string; v: string; tone?: 'greenInk' | 'red' }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 }}>
      <Text size={14} color="ink2" style={{ flex: 1 }}>{k}</Text>
      <Text size={15} weight="semibold" color={tone ?? 'ink'} numberOfLines={1} style={{ flexShrink: 1 }} selectable>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  badge: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  dark: { borderRadius: 16, paddingVertical: 18, alignItems: 'center', gap: 10 },
  digit: { width: 58, height: 66, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingTop: 12, paddingHorizontal: 16 },
  btn: { height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  warnIc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
});
