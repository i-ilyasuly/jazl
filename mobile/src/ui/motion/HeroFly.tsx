// 35-құжат 3.9 — карточкадан бетке «ұшып» өту (App Store-дағыдай), жұмсақ әрі тұрақты нұсқа.
// Reanimated-тің sharedTransitionTag мүмкіндігі әлі эксперименттік (Fabric-та кейде жыпылықтайды), сондықтан өзіміз жасаймыз:
//  1) карточка басылғанда оның фотосының экрандағы орны (measureInWindow) мен суреті есте сақталады;
//  2) ұсыныс беті (ол fade-пен ашылады) сол орыннан бастап фотоны үлкейтіп, жоғарғы толық енді суретке серіппемен «ұшырады»,
//     сыртқы бұрыштары 16 → 0; жеткен соң қабат сөніп, астындағы нағыз сурет қалады.
// Reduce Motion не 900 мс-тан ескі дерек — ұшу жоқ (бет қалыпты ашылады).
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

type Src = { slug: string; uri: string; x: number; y: number; w: number; h: number; r: Corners; at: number };
/** Фотоның бұрыштары: үстіңгі сол, үстіңгі оң, астыңғы оң, астыңғы сол (карточкада фотоның сыртқы бұрыштары ғана дөңгелек) */
type Corners = [number, number, number, number];
let pending: Src | null = null;

export function setHeroSource(s: Omit<Src, 'at'>) { pending = { ...s, at: Date.now() }; }
function take(slug: string) {
  const p = pending;
  pending = null;
  return p && p.slug === slug && Date.now() - p.at < 900 ? p : null;
}

export function HeroFly({ slug, width, height }: { slug: string; width: number; height: number }) {
  const reduce = useReducedMotion();
  const [src] = useState(() => (reduce ? null : take(slug)));
  const [done, setDone] = useState(src == null);
  const k = useSharedValue(0);
  const o = useSharedValue(1);
  useEffect(() => {
    if (!src) return;
    k.set(withSpring(1, { damping: 22, stiffness: 190, mass: 0.9 }));
    o.set(withDelay(380, withTiming(0, { duration: 180, easing: Easing.out(Easing.quad) }, (f) => { if (f) scheduleOnRN(setDone, true); })));
  }, [src, k, o]);
  const st = useAnimatedStyle(() => {
    if (!src) return {};
    const p = k.get(), q = 1 - Math.min(1, p);
    return {
      left: src.x + (0 - src.x) * p,
      top: src.y + (0 - src.y) * p,
      width: src.w + (width - src.w) * p,
      height: src.h + (height - src.h) * p,
      borderTopLeftRadius: src.r[0] * q, borderTopRightRadius: src.r[1] * q, borderBottomRightRadius: src.r[2] * q, borderBottomLeftRadius: src.r[3] * q,
      opacity: o.get(),
    };
  }, [src, width, height]);
  if (!src || done) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', overflow: 'hidden', zIndex: 50 }, st]}>
      <Image source={{ uri: src.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
    </Animated.View>
  );
}
