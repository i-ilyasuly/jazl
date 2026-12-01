// Ортақ анимация көмекшілері (Патша, 2026-12-01).
import { useEffect, useState } from 'react';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

/** Алғашқы көрсетуде 0-ден басталып, қысқа кідірістен соң нақты мәнге ауысады — NumberFlow «жүгіріп өсуі» үшін. Кейін мән өзгерсе — сол бойы аунайды. */
export function useCountUp(v: number, from = 0) {
  const reduce = useReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = setTimeout(() => setReady(true), 120); return () => clearTimeout(id); }, []);
  return reduce || ready ? v : from;
}

/** Сан санауышы (JS, бір мәтін үшін): 0-ден v-ға дейін ~0,8 с (ease-out) жүгіреді. Мәтін соңында дәл v — тесттер мен экран оқығышқа қолайлы. */
export function useTicker(v: number, ms = 800) {
  const reduce = useReducedMotion();
  const [x, setX] = useState(0);
  useEffect(() => {
    if (reduce) return;
    let raf = 0; const t0 = Date.now();
    const step = () => { const k = Math.min(1, (Date.now() - t0) / ms); setX(Math.round(v * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v, ms, reduce]);
  return reduce ? v : x;
}

/** Қате шайқалуы (анимация №7): өріс оңға-солға 4 рет тербеліп орнына келеді (кіру бетіндегі код өрісімен бірдей). */
export function useShake() {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const run = () => { if (!reduce) x.set(withSequence(withTiming(-10, { duration: 50 }), withTiming(9, { duration: 60 }), withTiming(-6, { duration: 55 }), withTiming(3, { duration: 50 }), withTiming(0, { duration: 45 }))); };
  return { style, run };
}
