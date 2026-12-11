// Профиль ішкі беттерінің қаңқасы (Figma 23 P1–P11, 17–22): навбар (‹ 44 ақ дөңгелек + ортада атауы 17 SemiBold),
// мазмұн — шегініс 8, аралық 8–14; төменде қара батырма (51 биік, бұрыш 18, шегініс 12/16/34).
import { type ReactNode } from 'react';
import { Stack } from 'expo-router';
import { Platform, StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Nav } from '@/packs/parts';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type ColorName } from '@/theme/tokens';
import { GlassButton } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import type { IconName } from '@/ui/icon-data';
import { SaveLabel } from '@/ui/Motion';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

/** Тақырып жолағындағы оң жақ әрекет (мыс. «Баптаулар» тісті доңғалағы) */
export type NavAction = { icon: IconName; label: string; onPress: () => void; testID?: string };

// Б кезеңі · 3.1 (нативтік сезім, Патша 2026-12-06): телефонда тақырып жолағы — жүйенің өзінікі (native Stack header).
// Клиент не көреді: iPhone-да «артқа» батырмасы жүйелік (iOS 26-да Liquid Glass), оны ұзақ басса алдыңғы беттер тізімі шығады;
// Android-та Material тақырып жолағы, «артқа» белгісі Android-тікі. Атауы ұзын болса жүйе өзі қысқартады.
// Түсі, қаріпі, орналасуы — Figma-дағыдай (фон bg, ортада 17 Semi Bold). Веб нұсқада (e2e сынақтары) бұрынғы Nav қалады.
const nativeHeader = Platform.OS !== 'web';

export function Page({ title, right, action, children, bottom, gap = 10, testID, scroll = true, ...rest }: { title: string; right?: ReactNode; action?: NavAction; children: ReactNode; bottom?: ReactNode; gap?: number; testID?: string; scroll?: boolean } & ScrollViewProps) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  // Айналдырғанда (анимация №2, Патша 2026-12-01): тақырып жолағының астында жұқа сызық пайда болады (iOS сияқты «шет» белгісі) — тыныш күйде Figma-дағыдай.
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.set(e.contentOffset.y); });
  const edge = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [0, 16], [0, 1], Extrapolation.CLAMP) }));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: nativeHeader ? 0 : ins.top }} testID={testID}>
      {nativeHeader ? (
        <Stack.Screen options={{
          headerShown: true,
          title,
          headerTitleAlign: 'center',
          headerBackButtonDisplayMode: 'minimal',
          headerTintColor: c.ink,
          headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17, color: c.ink },
          headerStyle: { backgroundColor: c.bg },
          headerShadowVisible: false,
          headerRight: action ? () => (
            <Pressable testID={action.testID} accessibilityLabel={action.label} onPress={action.onPress} scaleTo={0.92} hitSlop={10} style={st.navAct}>
              <Icon name={action.icon} size={22} color="ink" />
            </Pressable>
          ) : right ? () => right : undefined,
        }} />
      ) : <Nav title={title} right={right ?? (action ? <GlassButton icon={action.icon} label={action.label} onPress={action.onPress} testID={action.testID} /> : undefined)} />}
      <Animated.View pointerEvents="none" style={[{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }, edge]} />
      {/* 3.7: пернетақта ашылғанда төменгі батырма онымен бірге көтеріледі (Android-та да), мазмұн қысқарады */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {scroll ? (
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: bottom ? 24 : ins.bottom + 30, gap }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" {...rest}>{children}</Animated.ScrollView>
        ) : <View style={{ flex: 1, paddingHorizontal: 8, paddingTop: 8, gap }}>{children}</View>}
        {bottom ? <View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: Math.max(ins.bottom, 16) + 10, backgroundColor: c.bg }}>{bottom}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

// 35-құжат 2.11: busy — үш соғатын нүкте; done (doneTitle берілсе) — ✓ сызылып, «Сақталды» серіппемен шығады.
export function BigButton({ title, onPress, disabled, busy, done, doneTitle, testID, tone = 'ink' }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean; done?: boolean; doneTitle?: string; testID?: string; tone?: 'ink' | 'danger' }) {
  const { c, scheme } = useTheme();
  const bg = tone === 'danger' ? c.danger : c.ink;
  const fg = tone === 'danger' ? '#FFFFFF' : scheme === 'dark' ? c.bg : '#FFFFFF';
  return (
    <Pressable testID={testID} disabled={disabled || busy || done} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) }}
      style={[st.big, { backgroundColor: bg, opacity: disabled && !done ? 0.4 : 1 }]}>
      <SaveLabel state={done && doneTitle ? 'done' : busy ? 'busy' : 'idle'} title={title} doneTitle={doneTitle ?? title} color={fg} />
    </Pressable>
  );
}

export function Card({ children, style, r = 16 }: { children: ReactNode; style?: StyleProp<ViewStyle>; r?: number }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderRadius: r }, style]}>{children}</View>;
}

/** Ескертпе (Figma P1/P2: ақ, бұрыш 12, белгіше 18 + 13 Medium ink2) */
export function Note({ icon = 'gLock', children, bg = 'surface' }: { icon?: IconName; children: ReactNode; bg?: ColorName }) {
  const { c } = useTheme();
  return (
    <View style={[st.note, { backgroundColor: c[bg] }]}>
      <View style={{ paddingTop: 1 }}><Icon name={icon} size={18} color="ink2" /></View>
      <Text size={13} weight="medium" color="ink2" lineHeight={19} style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

/** Күй белгісі (реф. №22): Төленді (жасыл), Қайтарылды (сұр), Күтілуде (сары) … — 23 биік, бұрыш 12, 12 SemiBold */
export function StatusTag({ text, tone, icon, style }: { text: string; tone: 'green' | 'grey' | 'yellow' | 'blue' | 'violet'; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const map = { green: [c.greenSoft, 'greenInk'], grey: [c.fill, 'ink2'], yellow: [c.yellowSoft, 'yellowInk'], blue: [c.blueSoft, 'blue'], violet: [c.violetSoft, 'violetInk'] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[st.tag, { backgroundColor: bg }, style]}>
      {icon ? <Icon name={icon} size={13} color={fg} /> : null}
      <Text size={12} weight="semibold" color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

/** Бөлім атауы (Figma P4 «Қараша»: 14 SemiBold ink3, жиегі 10, үсті 8) */
export function Section({ children }: { children: string }) {
  return <Text size={14} weight="semibold" color="ink3" style={{ paddingLeft: 10, paddingTop: 8 }}>{children}</Text>;
}

export const st = StyleSheet.create({
  navAct: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  big: { height: 51, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 12 },
  tag: { alignSelf: 'flex-start', maxWidth: '100%', height: 23, borderRadius: 12, paddingLeft: 8, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 4 },
});
