// Төменгі парақ (Figma 10 E5, 14 «Сұрыптау парағы»): бұрыш 28, тұтқа 36×5, астында scrim.
// Ашылуы — серіппе (motion.sheet), жабылуы — саусақпен төмен тарту (жылдамдығы ескеріледі) не scrim-ді басу.
// Reduce Motion: тек мөлдірлік. Экран оқу құралы: модаль ретінде, «Жабу» әрекеті бар.
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable as RNPressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedKeyboard, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, type ColorName } from '@/theme/tokens';

const SPRING = { damping: 30, stiffness: 320, mass: 1 };

/** bg — парақ фоны: әдепкі surface; Figma 23 P6–P11 (тіл, қала, тақырып, шығу) — bg (сұр), ішіндегі топтар ақ */
export function Sheet({ open, onClose, children, bg = 'surface', grabber = true, corner }: { open: boolean; onClose: () => void; children: ReactNode; bg?: ColorName; grabber?: boolean; corner?: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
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
      fade.set(withTiming(0, { duration: reduce ? 150 : 180 }, (done) => { if (done && reduce) runOnJS(setMounted)(false); }));
      if (!reduce) y.set(withTiming(Math.max(h.get(), 300) + 40, { duration: 200, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(setMounted)(false); }));
    }
  }, [open, reduce, fade, y]); // eslint-disable-line react-hooks/exhaustive-deps
  const onLayout = (e: LayoutChangeEvent) => {
    const first = h.get() === 0;
    h.set(e.nativeEvent.layout.height);
    if (first && open && !reduce) { y.set(e.nativeEvent.layout.height); show(); }
  };

  const pan = Gesture.Pan()
    .onUpdate((e) => { y.set(Math.max(0, e.translationY)); })
    .onEnd((e) => {
      // Жабу сұралды — ата-ана шешеді: open=false болса, эффект парақты төмен әкетеді; ішкі қадамға (мыс. төлем тәсілі → төлем) оралса,
      // парақ орнына қайтады (Патша, 2026-12-04: «артқа свайп төлем бетін толық жауып тастайды»)
      y.set(withSpring(0, SPRING));
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(onClose)();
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
          <Animated.View onLayout={onLayout} accessibilityViewIsModal style={[s.sheet, { backgroundColor: c[bg], paddingBottom: Math.max(ins.bottom, 16) + 18 }, corner != null ? { borderTopLeftRadius: corner, borderTopRightRadius: corner } : null, sheetStyle]}>
            {grabber ? <View style={[s.grabber, { backgroundColor: c.track }]} /> : null}
            {children}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const s = StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, paddingHorizontal: 16, gap: 10 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: 4 },
});
