// Қосымша ішіндегі хабарландыру баннері (Duet 2 · 12, Figma 883:12012 жарық / 883:12125 қараңғы):
// қосымша ашық тұрғанда келген push жүйелік баннер орнына осы картамен көрсетіледі (lib/push.ts).
// Жоғарыдан түседі (status bar астында, жиектен 12), 6 с тұрады; жоғары сырғытса — жабылады; «Көру» не картаны басса — тиісті бетке.
import { useCallback, useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import type { BannerContent, PushData } from '@/lib/pushBanner';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../primitives/Icon';
import { Pressable } from '../primitives/Pressable';
import { sc, usePageScale } from '../layout/scale';
import { Text, TextScale } from '../primitives/Text';
import { alpha, fixed } from '@/theme/tokens';

type Shown = BannerContent & { id: number };
let emit: ((b: BannerContent) => void) | null = null;
let seq = 0;
/** Баннерді көрсету (бір уақытта біреу: жаңасы ескісін ауыстырады) */
export function showInApp(b: BannerContent) { emit?.(b); }

export function InAppBannerHost({ onOpen }: { onOpen: (data: PushData) => void }) {
  const [cur, setCur] = useState<Shown | null>(null);
  useEffect(() => {
    emit = (b) => { seq += 1; setCur({ ...b, id: seq }); };
    return () => { emit = null; };
  }, []);
  if (!cur) return null;
  return <BannerView key={cur.id} b={cur} onClose={() => setCur((x) => (x?.id === cur.id ? null : x))} onOpen={onOpen} />;
}

function BannerView({ b, onClose, onOpen }: { b: Shown; onClose: () => void; onOpen: (data: PushData) => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  const { width } = useWindowDimensions();
  const w = Math.min(width - z(24), 480);
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? 0 : -24);
  const o = useSharedValue(0);
  const hide = useCallback(() => {
    o.set(withTiming(0, { duration: 160 }, (d) => { if (d) scheduleOnRN(onClose); }));
    if (!reduce) y.set(withTiming(-16, { duration: 160 }));
  }, [o, y, reduce, onClose]);
  useEffect(() => {
    o.set(withTiming(1, { duration: reduce ? 150 : 240 }));
    if (!reduce) y.set(withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }));
    const tm = setTimeout(hide, 6000);
    return () => clearTimeout(tm);
  }, [hide, o, y, reduce]);
  const pan = Gesture.Pan()
    .onUpdate((e) => { y.set(Math.min(0, e.translationY)); })
    .onEnd((e) => { if (e.translationY < -20 || e.velocityY < -500) scheduleOnRN(hide); else y.set(withTiming(0, { duration: 160 })); });
  const a = useAnimatedStyle(() => ({ opacity: o.get(), transform: [{ translateY: y.get() }] }));
  const open = () => { hide(); onOpen(b.data); };
  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID="inapp-banner" accessibilityRole="alert" accessibilityLiveRegion="polite"
        style={[{ position: 'absolute', zIndex: 200, top: ins.top + z(4), left: (width - w) / 2, width: w }, a]}>
        <TextScale.Provider value={k}>
          <Pressable testID="inapp-banner-open" scaleTo={0.98} onPress={open} accessibilityLabel={`${b.title}${b.sub ? `. ${b.sub}` : ''}`}
            style={{ backgroundColor: c.elevated, borderRadius: z(22), paddingTop: z(12), paddingHorizontal: z(12), paddingBottom: z(8), gap: z(8), alignItems: 'center', boxShadow: `0px 10px 28px ${alpha(fixed.glassShadow, 0.16)}` }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: z(12), alignSelf: 'stretch' }}>
              {b.image
                ? <Image source={{ uri: b.image }} contentFit="cover" style={{ width: z(52), height: z(52), borderRadius: z(14), backgroundColor: c.surface2 }} />
                : <View style={{ width: z(52), height: z(52), borderRadius: z(14), backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="bell" size={z(24)} color="accentInk" /></View>}
              <View style={{ flex: 1, minWidth: 1, gap: z(2) }}>
                <Text type="micro" color="accentInk" numberOfLines={1}>{b.kicker}</Text>
                <Text type="bodyStrong" numberOfLines={2}>{b.title}</Text>
                {b.sub ? <Text type="caption" color="ink2" numberOfLines={2}>{b.sub}</Text> : null}
              </View>
              <Pressable testID="inapp-banner-view" onPress={open} hitSlop={6}
                style={{ backgroundColor: c.accentSoft, borderRadius: 999, paddingHorizontal: z(14), paddingVertical: z(8) }}>
                <Text type="button" color="accentInk">{t('Көру')}</Text>
              </Pressable>
            </View>
            <View style={{ width: z(36), height: z(4), borderRadius: z(2), backgroundColor: c.line }} />
          </Pressable>
        </TextScale.Provider>
      </Animated.View>
    </GestureDetector>
  );
}
