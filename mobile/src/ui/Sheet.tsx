// Төменгі парақ (Figma 10 E5, 14 «Сұрыптау парағы»): бұрыш 28, тұтқа 36×5, астында scrim.
// Ашылуы — серіппе (motion.sheet), жабылуы — саусақпен төмен тарту (жылдамдығы ескеріледі) не scrim-ді басу.
// Reduce Motion: тек мөлдірлік. Экран оқу құралы: модаль ретінде, «Жабу» әрекеті бар.
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable as RNPressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedKeyboard, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, type ColorName } from '@/theme/tokens';

const SPRING = { damping: 30, stiffness: 320, mass: 1 };

/** bg — парақ фоны: әдепкі surface; Figma 23 P6–P11 (тіл, қала, тақырып, шығу) — bg (сұр), ішіндегі топтар ақ */
export function Sheet({ open, onClose, children, bg = 'surface' }: { open: boolean; onClose: () => void; children: ReactNode; bg?: ColorName }) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const y = useSharedValue(height);
  const fade = useSharedValue(0);

  // Ашылғанда бірден монтаждаймыз (рендер кезінде күйді түзету — эффектсіз), жабылғанда анимация біткен соң алып тастаймыз
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      fade.set(withTiming(1, { duration: reduce ? 150 : 220 }));
      y.set(reduce ? 0 : withSpring(0, SPRING));
    } else {
      fade.set(withTiming(0, { duration: reduce ? 150 : 180 }, (done) => { if (done && reduce) runOnJS(setMounted)(false); }));
      if (!reduce) y.set(withTiming(height, { duration: 220 }, (done) => { if (done) runOnJS(setMounted)(false); }));
    }
  }, [open, reduce, height, fade, y]);

  const pan = Gesture.Pan()
    .onUpdate((e) => { y.set(Math.max(0, e.translationY)); })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(onClose)();
      else y.set(withSpring(0, SPRING));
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
          <Animated.View accessibilityViewIsModal style={[s.sheet, { backgroundColor: c[bg], paddingBottom: Math.max(ins.bottom, 16) + 18 }, sheetStyle]}>
            <View style={[s.grabber, { backgroundColor: c.track }]} />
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
