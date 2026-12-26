// Сәлемдесудің ортақ бөлшектері — «Қара сахна» (Патша бекітті, 2026-12-22): қара фон, ақ батырма, аз сөз. Түстер — түнгі тақырып (DarkScope).
// • Segments: төрт сурет жолағы (биіктігі 4, аралық 6), өткені ақ, қазіргісі толып келеді.
// • LangPill: «Қаз | Рус» (биіктігі 40, ішкі 32), бірінші бетте оң жақ жоғарыда.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useT, type Lang } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { fixed } from '@/theme/tokens';
import { GlassButton } from '@/ui/Glass';
import { Pressable } from '@/ui/Pressable';
import { sc, usePageScale } from '@/ui/scale';
import { Text } from '@/ui/Text';

// Кіру беттеріндегі (телефон, код, Telegram) «артқа» — iOS 26 шыны дөңгелегі (35-құжат 1.2); күндіз — ақ дөңгелек (cell), сұрғылт бетте көрінеді.
export function BackButton({ onPress, size = 40 }: { onPress?: () => void; size?: number }) {
  const { t } = useT();
  const { c, scheme } = useTheme();
  return <GlassButton icon="back" tint={scheme === 'dark' ? undefined : c.cell} label={t('Артқа')} onPress={onPress ?? goBack} size={size} iconSize={size >= 44 ? 22 : 20} testID="auth-back" />;
}

/** Суреттердің барысы: өткені ақ, қазіргісі ms ішінде толады. ms = 0 — қозғалыссыз (Reduce Motion): қазіргісі бірден ақ */
export function Segments({ at, of, ms, play }: { at: number; of: number; ms: number; play: number }) {
  const k = usePageScale();
  return (
    <View style={{ height: sc(4, k), flexDirection: 'row', gap: sc(6, k), alignSelf: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: of }, (_, i) => <Segment key={i} state={i < at ? 'done' : i > at ? 'off' : 'now'} ms={ms} play={play} />)}
    </View>
  );
}

function Segment({ state, ms, play }: { state: 'done' | 'now' | 'off'; ms: number; play: number }) {
  const k = usePageScale();
  const w = sc(30, k);
  const p = useSharedValue(state === 'done' ? 1 : 0);
  useEffect(() => {
    if (state !== 'now') { p.set(state === 'done' ? 1 : 0); return; }
    p.set(0); p.set(withTiming(1, { duration: ms, easing: Easing.linear }));
  }, [state, ms, play, p]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: (p.get() - 1) * w }] }));
  return (
    <View style={{ width: w, height: sc(4, k), borderRadius: 999, overflow: 'hidden', backgroundColor: fixed.stageTrack }}>
      <Animated.View style={[{ width: w, height: sc(4, k), borderRadius: 999, backgroundColor: fixed.white }, a]} />
    </View>
  );
}

/** Сәлемдесудегі ауыстырғыш «Қаз | Рус | Eng» (Figma 02, EN кадр): әр тіл өз атымен */
const LANGS: { key: Lang; short: string; name: string }[] = [{ key: 'kk', short: 'Қаз', name: 'Қазақша' }, { key: 'ru', short: 'Рус', name: 'Русский' }, { key: 'en', short: 'Eng', name: 'English' }];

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
