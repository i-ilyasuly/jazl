// 35-құжат 3.3 (Reacticx «Context Menu», iOS-тағыдай): карточканы ұзақ басқанда (0,35 с) діріл беріліп, карточка орнында сәл
// көтеріледі, арты бұлдырап күңгірттенеді, жанында (астында, орын болмаса — үстінде) шыны мәзір серіппемен ашылады.
// Мәзір тармағын не бос жерді басса — жабылады. Reduce Motion — тек мөлдірлік. Экран оқу құралына: модаль, «Жабу» әрекеті.
import { BlurView } from 'expo-blur';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable as RNPressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';
import { Glass } from './Glass';
import { Icon } from './Icon';
import type { IconName } from './icon-data';
import { Pressable } from './Pressable';
import { Text } from './Text';

export type MenuItem = { label: string; icon: IconName; onPress: () => void; tone?: 'danger'; testID?: string };
type Rect = { x: number; y: number; w: number; h: number };
type State = { rect: Rect; preview: ReactNode; items: MenuItem[] } | null;
type Ref = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;

const Ctx = createContext<(ref: Ref, preview: ReactNode, items: MenuItem[]) => void>(() => undefined);
export const useContextMenu = () => useContext(Ctx);

const MENU_W = 250, ROW = 46, GAP = 10;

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
  const lift = useSharedValue(0);
  const shift = useSharedValue(0);
  useEffect(() => {
    lift.set(reduce ? 1 : withSpring(1, { damping: 14, stiffness: 260, mass: 0.7 }));
    shift.set(reduce ? cardY - rect.y : withSpring(cardY - rect.y, { damping: 20, stiffness: 240 }));
  }, [lift, shift, reduce, cardY, rect.y]);
  const cardSt = useAnimatedStyle(() => ({ transform: [{ translateY: shift.get() }, { scale: 1 + lift.get() * 0.03 }] }));
  const pick = (it: MenuItem) => { onClose(); setTimeout(it.onPress, 0); };
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={StyleSheet.absoluteFill}>
        {Platform.OS === 'web' ? null : <BlurView intensity={22} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(0,0,0,0.45)' : 'rgba(20,20,20,0.22)' }]} />
        <RNPressable accessibilityRole="button" accessibilityLabel={t('Жабу')} style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      {/* Көтерілген карточка — нақты карточканың дәл орнында, басылмайды */}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h }, s.cardShadow, cardSt]}>
        {st.preview}
      </Animated.View>
      <Animated.View accessibilityViewIsModal entering={reduce ? FadeIn.duration(150) : ZoomIn.springify().damping(16).stiffness(240)}
        style={[{ position: 'absolute', left: menuX, top: menuY, width: MENU_W, transformOrigin: below ? 'top right' : 'bottom right' }, s.menuShadow]}>
        <Glass radius={14} style={{ borderRadius: 14 }}>
          <View style={{ backgroundColor: Platform.OS === 'web' ? c.surface : 'transparent' }}>
            {items.map((it, i) => {
              const col: ColorName = it.tone === 'danger' ? 'red' : 'ink';
              return (
                <Pressable key={it.label} testID={it.testID} accessibilityRole="menuitem" accessibilityLabel={it.label} scaleTo={1} feedback="selection" onPress={() => pick(it)}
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
  cardShadow: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  menuShadow: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
});
