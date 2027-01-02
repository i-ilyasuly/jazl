// 35-құжат 3.3: карточканы ұзақ басқанда — контекст мәзірі. Патша, 2026-12-06: «тым қатты анимация, ойыншық сияқты» →
// серіппе мен секіру алынды. Бәрі бір қозғалыспен, 240 мс, тербелмейтін қисықпен (iOS-тың өз мәзіріндей):
//  • карточка басылған күйінен (0,97) бастап 1-ге дейін тегіс оралады (бұрын 0,97 → 1,03 секіріп, тербелетін);
//  • мәзір 0,94 → 1 өлшеммен, мөлдірліктен шығады (бұрын нөлден серіппемен «атылатын»);
//  • жабылғанда да тегіс жоғалады (бұрын бірден жоқ болатын).
// iOS — артқы фон бұлдырайды; Android — тек күңгірт қабат (Material), бұлдырату жоқ. Reduce Motion — тек мөлдірлік.
import { BlurView } from 'expo-blur';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable as RNPressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Glass } from '../primitives/Glass';
import { Icon } from '../primitives/Icon';
import type { IconName } from '../primitives/iconData';
import { Pressable } from '../primitives/Pressable';
import { Text } from '../primitives/Text';
import { alpha, fixed } from '@/theme/tokens';

export type MenuItem = { label: string; icon: IconName; onPress: () => void; tone?: 'danger'; testID?: string };
type Rect = { x: number; y: number; w: number; h: number };
type State = { rect: Rect; preview: ReactNode; items: MenuItem[] } | null;
type Ref = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;

const Ctx = createContext<(ref: Ref, preview: ReactNode, items: MenuItem[]) => void>(() => undefined);
export const useContextMenu = () => useContext(Ctx);

const MENU_W = 250, ROW = 46, GAP = 10;
const EASE = Easing.bezier(0.23, 1, 0.32, 1);
const OPEN = { duration: 240, easing: EASE };
const CLOSE = { duration: 160, easing: Easing.bezier(0.4, 0, 1, 1) };
const PRESSED = 0.97; // Pressable-дің басылған өлшемі (motion.press.scale) — көшірме осыдан басталады, секіріс жоқ

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<State>(null);
  const open = useCallback((ref: Ref, preview: ReactNode, items: MenuItem[]) => {
    ref?.measureInWindow((x, y, w, h) => { if (w > 0) setSt({ rect: { x, y, w, h }, preview, items }); });
  }, []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {st ? <Menu st={st} onClose={() => setSt(null)} /> : null}
    </Ctx.Provider>
  );
}

function Menu({ st, onClose }: { st: NonNullable<State>; onClose: () => void }) {
  const { c, scheme } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const reduce = useReducedMotion();
  const { rect, items } = st;
  const menuH = items.length * ROW;
  // Орналасу: мәзір карточканың астында; орын жетпесе — үстінде; екеуі де жетпесе — карточканы жоғары ығыстырамыз
  const top = ins.top + 8, bottom = H - ins.bottom - 8;
  let cardY = rect.y;
  let below = cardY + rect.h + GAP + menuH <= bottom;
  if (!below && cardY - GAP - menuH < top) { cardY = Math.max(top, bottom - menuH - GAP - rect.h); below = true; }
  const menuY = below ? cardY + rect.h + GAP : cardY - GAP - menuH;
  const menuX = Math.min(Math.max(12, rect.x + rect.w - MENU_W), W - MENU_W - 12);
  const p = useSharedValue(0);
  const [closing, setClosing] = useState(false);
  useEffect(() => { p.set(withTiming(1, reduce ? { duration: 150 } : OPEN)); }, [p, reduce]);
  const close = (after?: () => void) => {
    if (closing) return;
    setClosing(true);
    p.set(withTiming(0, CLOSE, (done) => { if (done) { scheduleOnRN(onClose); if (after) scheduleOnRN(after); } }));
  };
  const dy = cardY - rect.y;
  const backSt = useAnimatedStyle(() => ({ opacity: p.get() }));
  const cardSt = useAnimatedStyle(() => (reduce
    ? { transform: [{ translateY: dy }] }
    : { transform: [{ translateY: dy * p.get() }, { scale: PRESSED + (1 - PRESSED) * p.get() }] }));
  const menuSt = useAnimatedStyle(() => (reduce
    ? { opacity: p.get() }
    : { opacity: p.get(), transform: [{ scale: 0.94 + 0.06 * p.get() }] }));
  const ios = Platform.OS === 'ios';
  const pick = (it: MenuItem) => close(it.onPress);
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      <Animated.View style={[StyleSheet.absoluteFill, backSt]}>
        {ios ? <BlurView intensity={18} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? alpha(fixed.black, 0.45) : ios ? alpha(fixed.ink, 0.16) : alpha(fixed.black, 0.32) }]} />
        <RNPressable accessibilityRole="button" accessibilityLabel={t('Жабу')} style={StyleSheet.absoluteFill} onPress={() => close()} />
      </Animated.View>
      {/* Карточка — нақты карточканың дәл орнында, басылмайды */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 16 }, s.cardShadow, cardSt]}>
        {st.preview}
      </Animated.View>
      <Animated.View accessibilityViewIsModal pointerEvents={closing ? 'none' : 'auto'}
        style={[{ position: 'absolute', left: menuX, top: menuY, width: MENU_W, transformOrigin: below ? 'top right' : 'bottom right', borderRadius: ios ? 14 : 12 }, s.menuShadow, menuSt]}>
        <Glass radius={ios ? 14 : 12} style={{ borderRadius: ios ? 14 : 12 }}>
          {/* Android/веб, түнгі режим: мәзір күңгірт фонға сіңіп кетпеуі үшін жұқа жиек */}
          <View style={{ backgroundColor: ios ? 'transparent' : c.panel, borderRadius: 12, borderWidth: ios || scheme !== 'dark' ? 0 : StyleSheet.hairlineWidth, borderColor: c.line }}>
            {items.map((it, i) => {
              const col: ColorName = it.tone === 'danger' ? 'red' : 'ink';
              return (
                <Pressable key={it.label} testID={it.testID} accessibilityRole="menuitem" accessibilityLabel={it.label} scaleTo={1} onPress={() => pick(it)}
                  style={[s.row, i < items.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line } : null]}>
                  <Text size={16} color={col} style={{ flex: 1 }} numberOfLines={1}>{it.label}</Text>
                  <Icon name={it.icon} size={20} color={col} />
                </Pressable>
              );
            })}
          </View>
        </Glass>
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  // boxShadow — екі платформада бірдей көрінеді (бұрынғы elevation Android-та қатты қара жиек беретін)
  cardShadow: { boxShadow: `0 8px 24px ${alpha(fixed.black, 0.12)}` },
  menuShadow: { boxShadow: `0 6px 20px ${alpha(fixed.black, 0.12)}` },
});
