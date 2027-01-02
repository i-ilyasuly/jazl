// Гүл мөр: «Гүл» маскотының сиямен басылған ізі (Патша бекіткен «Билет» беті, 2026-12-28; Figma «Гүл мөр»). Алынған әр бірліктің орнында тұрады.
// press — дәл қазір алынғаны: белгі ✓-ға айналып болған соң мөр жоғарыдан түсіп басылады (бірнешеуі кезекпен). Reduce Motion — бірден басылып тұрады.
// Мағынасын астындағы күні айтады, сондықтан экран оқығышқа көрінбейді.
import { memo, useEffect } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse } from 'react-native-svg';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorName } from '@/theme/tokens';

const PETALS = [0, 60, 120, 180, 240, 300];
/** «Гүл» сахнасында ✓ осы уақытта бітеді */
const AFTER_CHECK = 900;

interface Props { size: number; color: ColorName; rotate?: number; faded?: boolean; /** нешінші болып басылады (0, 1, …); берілмесе — қимылсыз */ press?: number; testID?: string }

export const FlowerStamp = memo(function FlowerStamp({ size, color, rotate = 0, faded = false, press, testID }: Props) {
  const { c } = useTheme();
  const reduce = useReducedMotion();
  const still = reduce || press === undefined;
  const k = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) { k.set(1); return; }
    k.set(withDelay(AFTER_CHECK + press * 180, withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) })));
    return () => cancelAnimation(k);
  }, [still, press, k]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, k.get() * 2), transform: [{ scale: 1.7 - 0.7 * k.get() }] }));
  return (
    <Animated.View testID={testID} style={[{ width: size, height: size }, anim]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      <Svg width={size} height={size} viewBox="-100 -100 200 200" opacity={faded ? 0.62 : 1} style={{ transform: [{ rotate: `${rotate}deg` }] }}>
        <Circle r={92} fill="none" stroke={c[color]} strokeWidth={8} />
        {PETALS.map((a) => <Ellipse key={a} cx={0} cy={-45} rx={13} ry={31} fill={c[color]} transform={`rotate(${a})`} />)}
        <Circle r={8.5} fill={c[color]} />
      </Svg>
    </Animated.View>
  );
});
