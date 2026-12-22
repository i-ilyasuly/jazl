// Сәлемдесудің ортақ бөлшектері — «Қара сахна» (Патша бекітті, 2026-12-22): қара фон, ақ батырма, аз сөз. Түстер — түнгі тақырып (DarkScope).
// • Segments: 3 қадам жолағы (биіктігі 4, аралық 6), өткені ақ.
// • LangPill: «Қаз | Рус» (биіктігі 40, ішкі 32), бірінші бетте оң жақ жоғарыда.
// • CityRow: 68 биік, бұрышы 22. Таңдалғаны — ақ фон, қара жазу, көк белгі; ашылмағаны — қою сұр, «Жуырда».
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming } from 'react-native-reanimated';

import { useT, type Lang } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

// Кіру беттеріндегі (телефон, код, Telegram) «артқа» — iOS 26 шыны дөңгелегі (35-құжат 1.2), бұрынғыдай.
export function BackButton({ onPress, size = 40 }: { onPress?: () => void; size?: number }) {
  const { t } = useT();
  return <GlassButton icon="back" label={t('Артқа')} onPress={onPress ?? goBack} size={size} iconSize={size >= 44 ? 22 : 20} testID="auth-back" />;
}

export function Segments({ step, of = 3 }: { step: number; of?: number }) {
  const k = usePageScale();
  return (
    <View style={{ height: sc(4, k), flexDirection: 'row', gap: sc(6, k) }} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: of, now: step }}>
      {Array.from({ length: of }, (_, i) => <Segment key={i} on={i < step} />)}
    </View>
  );
}

function Segment({ on }: { on: boolean }) {
  const k = usePageScale();
  const reduce = useReducedMotion();
  const a = useAnimatedStyle(() => ({ opacity: reduce ? Number(on) : withTiming(Number(on), { duration: 260 }) }), [on, reduce]);
  return (
    <View style={{ flex: 1, height: sc(4, k), borderRadius: 999, overflow: 'hidden', backgroundColor: fixed.stagePetalOff }}>
      <Animated.View style={[{ flex: 1, backgroundColor: fixed.white }, a]} />
    </View>
  );
}

const LANGS: { key: Lang; short: string; name: string }[] = [{ key: 'kk', short: 'Қаз', name: 'Қазақша' }, { key: 'ru', short: 'Рус', name: 'Русский' }];

export function LangPill() {
  const { c } = useTheme();
  const { lang, setLang } = useT();
  const k = usePageScale();
  return (
    <View accessibilityRole="radiogroup" style={{ height: sc(40, k), borderRadius: 999, padding: sc(4, k), flexDirection: 'row', backgroundColor: c.surface2 }}>
      {LANGS.map((l) => {
        const on = l.key === lang;
        return (
          <Pressable key={l.key} testID={`welcome-lang-${l.key}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={l.name} hitSlop={6} scaleTo={0.96} onPress={() => setLang(l.key)}
            style={{ height: sc(32, k), borderRadius: 999, paddingHorizontal: sc(14, k), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? fixed.white : undefined }}>
            <Text exact size={14} weight="semibold" tracking={0} color={on ? 'dBg' : 'ink2'}>{l.short}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CityRow({ label, open, selected, onPress, testID }: { label: string; open: boolean; selected: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const k = usePageScale();
  const reduce = useReducedMotion();
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: selected ? (reduce ? 1 : withSpring(1, { damping: 14, stiffness: 320 })) : 0.6 }], opacity: selected ? 1 : 0 }), [selected, reduce]);
  const box = { height: sc(68, k), borderRadius: sc(22, k), paddingLeft: sc(20, k), paddingRight: sc(18, k), flexDirection: 'row', alignItems: 'center', gap: sc(14, k), backgroundColor: selected ? fixed.white : c.dSurface } as const;
  // Ашылмаған қала басылмайды, бірақ бозармайды (Pressable disabled 0.45 мөлдірлік берер еді)
  if (!open) return (
    <View testID={testID} accessible accessibilityRole="radio" accessibilityState={{ selected: false, disabled: true }} accessibilityLabel={`${label}, ${t('Жуырда')}`} style={box}>
      <Text exact size={19} weight="semibold" tracking={-1.6} color="ink3" style={{ flex: 1 }}>{label}</Text>
      <View style={{ borderRadius: 999, paddingVertical: sc(6, k), paddingHorizontal: sc(11, k), backgroundColor: c.surface2 }}>
        <Text exact size={13} weight="semibold" tracking={0} color="ink3">{t('Жуырда')}</Text>
      </View>
    </View>
  );
  return (
    <Pressable testID={testID} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${label}, ${t('Қазір ашық|ctx:city')}`} scaleTo={0.985} onPress={onPress} style={box}>
      <View style={{ flex: 1, gap: sc(1, k) }}>
        <Text exact size={19} weight="bold" tracking={-1.6} color={selected ? 'dBg' : 'ink'}>{label}</Text>
        <Text exact size={13} weight="medium" tracking={0} color={selected ? 'line' : 'ink2'}>{t('Қазір ашық|ctx:city')}</Text>
      </View>
      <View style={{ width: sc(26, k), height: sc(26, k), borderRadius: 999, borderWidth: selected ? 0 : 2, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, backgroundColor: fixed.brand, alignItems: 'center', justifyContent: 'center' }, dot]}>
          <Icon name="checkBold" size={sc(14, k)} color="onAccent" />
        </Animated.View>
      </View>
    </Pressable>
  );
}
