// «Кассирге көрсету» — тірі растау экраны (mini app Success.tsx LiveUse порты, Патша 2026-12-01: «Көрсету маңызды, ол кассирге көрсетіледі»).
// Скриншоттан айыру үшін: секундпен жүріп тұрған сағат, жыпылықтаған нүкте, ақырын тербелген белгі, кері санақ жолағы;
// 5 минуттан кейін экран сұр болады («Ескірді»). Жарықтық — экран ашық тұрғанда сөнбейді (expo-keep-awake).
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useT } from '@/i18n';
import { useSensitive } from '@/lib/sensitive';
import { Pressable } from '@/ui/Pressable';
import { Sway } from '@/ui/Sway';
import { Text } from '@/ui/Text';
import { alpha, fixed } from '@/theme/tokens';

export const LIVE_MS = 5 * 60_000;
const hms = (d: Date) => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Almaty' });

function Body({ at, units, title, venue, left, total, word, onClose }: { at: string; units: number; title: string; venue: string; left: number; total: number; word: string; onClose: () => void }) {
  // Экран сөнбесін (тек телефонда; вебте Wake Lock қатесі болмасын)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void activateKeepAwakeAsync('live-show').catch(() => undefined);
    return () => { void Promise.resolve(deactivateKeepAwake('live-show')).catch(() => undefined); };
  }, []);
  const { t, tt } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  const start = new Date(at).getTime();
  const leftMs = Math.max(0, start + LIVE_MS - now.getTime());
  const old = leftMs === 0;
  const mm = Math.floor(leftMs / 60000), ss = Math.floor((leftMs % 60000) / 1000);
  const blink = useSharedValue(1);
  useEffect(() => {
    if (reduce || old) { cancelAnimation(blink); blink.set(1); return; }
    blink.set(withRepeat(withTiming(0.25, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(blink);
  }, [reduce, old, blink]);
  const dot = useAnimatedStyle(() => ({ opacity: blink.get() }));
  const bg = old ? fixed.liveOld : fixed.paidGreen;
  return (
    <View style={[s.page, { backgroundColor: bg, paddingTop: ins.top + 40, paddingBottom: ins.bottom + 20 }]} testID="live-show" accessibilityLiveRegion="polite">
      <View style={s.pill}>
        <Animated.View style={[s.dot, { backgroundColor: old ? fixed.liveOldDot : fixed.scanOk }, dot]} />
        <Text size={14} weight="semibold" style={{ color: fixed.white }}>{old ? t('Ескірді') : t('Төленді · кассирге көрсетіңіз')}</Text>
      </View>
      {old ? null : (
        <Sway style={s.check}>
          <Svg width={56} height={56} viewBox="0 0 24 24"><Path d="M5 12.5L10 17L19 7.5" stroke={fixed.paidGreen} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
        </Sway>
      )}
      <Text size={30} weight="bold" align="center" style={{ color: fixed.white }}>{`${units} × ${title}`}</Text>
      <Text size={16} align="center" style={{ color: alpha(fixed.white, 0.85) }}>{venue}</Text>
      <Text size={56} weight="bold" align="center" style={{ color: fixed.white, fontVariant: ['tabular-nums'], marginTop: 8 }} testID="live-clock">{hms(now)}</Text>
      <Text size={14} align="center" style={{ color: alpha(fixed.white, 0.8) }}>{tt('Қолданылды: {0}', [hms(new Date(at))])}</Text>
      <View style={s.bar}><View style={{ width: `${(leftMs / LIVE_MS) * 100}%`, height: 6, borderRadius: 3, backgroundColor: fixed.white }} /></View>
      <Text size={14} align="center" style={{ color: alpha(fixed.white, 0.85) }}>{old ? t('Бұл растау енді жарамсыз') : tt('Экран жарамды: {0}', [`${mm}:${String(ss).padStart(2, '0')}`])}</Text>
      <View style={{ flex: 1 }} />
      <Text size={13} align="center" style={{ color: alpha(fixed.white, 0.75) }}>{tt('Пакетте қалды: {0} / {1} {2}. Кассир уақыттың жүріп тұрғанын және мекеме атауын көреді — бұл скриншот емес екенінің белгісі.', [left, total, word])}</Text>
      <Pressable testID="live-close" onPress={onClose} style={s.btn} accessibilityRole="button"><Text size={17} weight="semibold" style={{ color: bg }}>{t('Дайын')}</Text></Pressable>
    </View>
  );
}

export function LiveShow(p: { open: boolean; at: string; units: number; title: string; venue: string; left: number; total: number; word: string; onClose: () => void }) {
  useSensitive('live-show', p.open); // H5 · P3: «Кассирге көрсету»
  return (
    <Modal visible={p.open} animationType="slide" onRequestClose={p.onClose} statusBarTranslucent>
      {p.open ? <Body {...p} /> : null}
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 24, gap: 10, alignItems: 'stretch' },
  pill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: alpha(fixed.black, 0.18) },
  dot: { width: 9, height: 9, borderRadius: 5 },
  check: { width: 96, height: 96, borderRadius: 48, backgroundColor: fixed.white, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginVertical: 8 },
  bar: { height: 6, borderRadius: 3, backgroundColor: alpha(fixed.white, 0.25), overflow: 'hidden', marginTop: 8 },
  btn: { height: 52, borderRadius: 16, backgroundColor: fixed.white, alignItems: 'center', justifyContent: 'center' },
});
