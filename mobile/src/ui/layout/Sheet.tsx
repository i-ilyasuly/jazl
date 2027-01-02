// Төменгі парақ (Figma 10 E5, 14 «Сұрыптау парағы»): бұрыш 28, тұтқа 36×5, астында scrim.
// Duet (27-блок, 05 «Төлем парағы»): фоны sheet (бет түсі — ішіндегі ақ карточкалар көрінсін), бұрышы 24, тұтқа 36×5 line түсті, шегініс 10/20/34(қауіпсіз аймақ)/20, аралық 14;
// бәрі бет масштабымен k (Figma 393 енге салынған — тар телефонда бірге кішірейеді, мәтін де).
// Ашылуы — серіппе (motion.sheet), жабылуы — саусақпен төмен тарту (жылдамдығы ескеріледі) не scrim-ді басу.
// Reduce Motion: тек мөлдірлік. Экран оқу құралы: модаль ретінде, «Жабу» әрекеті бар.
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable as RNPressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, FadeInDown, useAnimatedKeyboard, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { sc, usePageScale } from '@/ui/layout/scale';
import { TextScale } from '@/ui/primitives/Text';

const SPRING = { damping: 30, stiffness: 320, mass: 1 };

/** bg — парақ фоны: әдепкі sheet; Figma 23 P6–P11 (тіл, қала, тақырып, шығу) — bg (сұр), ішіндегі топтар ақ */
/** trayKey (35-құжат 3.1, Reacticx «Tray»): берілсе, парақ қадамнан қадамға (мыс. төлем → тәсіл → Kaspi) биіктігін серіппемен
 *  өзгертіп ауысады, ескі мазмұн сөніп, жаңасы сәл үлкейіп шығады — парақ жабылып-ашылмайды, «бір тірі қорап» сезімі. */
/** padX — бүйір шегінісі: әдепкі 20 (Duet 05); профиль парақтары (Figma 22–23: тіл, қала, тақырып, шығу) — 16 */
/** onSwipeClose — саусақпен төмен тартқанда (берілмесе — onClose). Көп қадамды парақта (төлем): жүйелік «артқа» бір қадам артқа,
 *  ал төмен тарту — парақты толық жабады (Патша, 2026-12-20: «төлем бетін свайппен жабу мүмкін емес»). */
export function Sheet({ open, onClose, onSwipeClose, children, bg = 'sheet', grabber = true, corner = 24, trayKey, padX = 20 }: { open: boolean; onClose: () => void; onSwipeClose?: () => void; children: ReactNode; bg?: ColorName; grabber?: boolean; corner?: number; trayKey?: string; padX?: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const k = usePageScale();
  const [mounted, setMounted] = useState(open);
  // Жылдамдық (Патша, 2026-12-01: «қатып, жай шығады»): бұрын парақ экранның бүкіл биіктігінен (≈850 px) серіппемен ұшып келетін.
  // Енді — өз биіктігінен, 260 мс iOS қисығымен (ease-out); биіктік onLayout-та өлшенеді, сол кадрда анимация басталады.
  const y = useSharedValue(height);
  const h = useSharedValue(0);
  const fade = useSharedValue(0);

  // Ашылғанда бірден монтаждаймыз (рендер кезінде күйді түзету — эффектсіз), жабылғанда анимация біткен соң алып тастаймыз
  if (open && !mounted) setMounted(true);

  const show = () => {
    'worklet';
    y.set(withTiming(0, { duration: 260, easing: Easing.bezier(0.2, 0.9, 0.25, 1) }));
  };
  useEffect(() => {
    if (open) {
      fade.set(withTiming(1, { duration: reduce ? 150 : 200 }));
      if (reduce) y.set(0); else if (h.get() > 0) { y.set(h.get()); show(); }
    } else {
      fade.set(withTiming(0, { duration: reduce ? 150 : 180 }, (done) => { if (done && reduce) scheduleOnRN(setMounted, false); }));
      if (!reduce) y.set(withTiming(Math.max(h.get(), 300) + 40, { duration: 220, easing: Easing.out(Easing.cubic) }, (done) => { if (done) scheduleOnRN(setMounted, false); }));
    }
  }, [open, reduce, fade, y]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLayout = (e: LayoutChangeEvent) => {
    const first = h.get() === 0;
    h.set(e.nativeEvent.layout.height);
    if (first && open && !reduce) { y.set(e.nativeEvent.layout.height); show(); }
  };

  // Жабу сұралды — ата-ана шешеді: open=false болса, эффект парақты ТҰРҒАН ЖЕРІНЕН төмен әкетеді; ішкі қадамға (мыс. төлем тәсілі → төлем)
  // оралса (open өзгермейді), парақ орнына қайтады (Патша, 2026-12-04: «артқа свайп төлем бетін толық жауып тастайды»).
  // Бұрын onEnd әуелі парақты 0-ге серпілтіп, сосын жабатын — жоғары-төмен «секіру» (Патша, 2026-12-04: «секіріп барып жабылады»).
  const isOpen = useSharedValue(open ? 1 : 0);
  useEffect(() => { isOpen.set(open ? 1 : 0); }, [open, isOpen]);
  const tryClose = () => {
    (onSwipeClose ?? onClose)();
    setTimeout(() => { if (isOpen.get() === 1) y.set(withSpring(0, SPRING)); }, 120);
  };
  // 3.3 (нативтік сезім): жоғары тартқанда қатты тоқтамайды — iOS парағындағыдай «резеңке» қарсылықпен сәл созылады;
  // жіберген кезде саусақтың жылдамдығы серіппеге беріледі (орнына тегіс оралады, кенет тоқтамайды).
  const pan = Gesture.Pan()
    .onUpdate((e) => { const d = e.translationY; y.set(d >= 0 ? d : -Math.min(28, Math.sqrt(-d) * 2.2)); })
    .onEnd((e) => {
      if (e.translationY > Math.min(120, h.get() * 0.3) || e.velocityY > 900) scheduleOnRN(tryClose);
      else y.set(withSpring(0, { ...SPRING, velocity: e.velocityY }));
    });

  // Пернетақта ашылса — парақ сонша жоғары көтеріледі (Патша, 2026-12-01: «Код енгізу» өрісін пернетақта жауып қалған).
  // Modal ішінде Android adjustResize жұмыс істемейді — сондықтан Reanimated-тің пернетақта биіктігін тікелей қолданамыз.
  const kb = useAnimatedKeyboard();
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() - kb.height.get() }], opacity: reduce ? fade.get() : 1 }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: fade.get() }));

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }, scrimStyle]}>
          <RNPressable accessibilityRole="button" accessibilityLabel={t('Жабу')} style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View onLayout={onLayout} accessibilityViewIsModal style={[s.sheet, { backgroundColor: c[bg], paddingTop: sc(10, k), paddingHorizontal: sc(padX, k), gap: sc(14, k), paddingBottom: Math.max(ins.bottom, sc(20, k)) + sc(14, k), borderTopLeftRadius: sc(corner, k), borderTopRightRadius: sc(corner, k) }, sheetStyle]}>
            {/* Резеңке созылғанда астынан саңылау көрінбеуі үшін — парақ түсімен төмен қарай жалғасы */}
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: -40, height: 40, backgroundColor: c[bg] }} />
            {grabber ? <View style={[s.grabber, { width: sc(36, k), height: sc(5, k), backgroundColor: c.line }]} /> : null}
            <TextScale.Provider value={k}>{trayKey != null ? <Tray k={trayKey}>{children}</Tray> : children}</TextScale.Provider>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

// Tray денесі: мазмұн абсолютті өлшенеді, сыртқы қорап биіктігі соған серіппемен жетеді (бірінші өлшем — анимациясыз).
const TRAY = { damping: 24, stiffness: 260, mass: 0.9 };
function Tray({ k, children }: { k: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const hv = useSharedValue(-1);
  const [ready, setReady] = useState(false);
  // Қадам ауысқанын рендер кезінде күймен белгілейміз (ref рендерде оқылмайды)
  const [prev, setPrev] = useState(k);
  const [moved, setMoved] = useState(false);
  if (prev !== k) { setPrev(k); setMoved(true); }
  const onLayout = (e: LayoutChangeEvent) => {
    const v = Math.ceil(e.nativeEvent.layout.height);
    if (hv.get() < 0 || reduce) hv.set(v); else hv.set(withSpring(v, TRAY));
    if (!ready) setReady(true);
  };
  const box = useAnimatedStyle(() => (hv.get() < 0 ? {} : { height: hv.get() }));
  return (
    <Animated.View style={[{ overflow: 'hidden' }, box]}>
      {/* Алғашқы өлшемге дейін мазмұн қалыпты ағында (парақтың өз биіктігі дұрыс өлшенсін), содан кейін — абсолютті */}
      <View style={ready ? s.trayIn : null} onLayout={onLayout}>
        <Animated.View key={k} entering={moved && !reduce ? FadeInDown.duration(240).delay(40).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] }) : undefined}>
          {children}
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  trayIn: { position: 'absolute', top: 0, left: 0, right: 0 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  grabber: { alignSelf: 'center', borderRadius: 999 },
});
