// Профиль ішкі беттерінің қаңқасы — Duet (Figma 27-блок, 20–23 бөлімдер: 834:14670 «Профильді өзгерту», 834:15768 «Шарттар», 834:13923 «Қауіпсіздік»).
// Бет фоны dBg (ақ). Навигация күй жолағынан 2 төмен: ‹ — 44 дөңгелек (dSurface, белгіше 24), ортада атауы Duet/H3, оң жақта — әрекет не бос 44.
// Мазмұн навигациядан 12 төмен, екі шеттен 16; топтар — dSurface, бұрыш 24 (жолдар арасы 1 px line), жеке блоктар — бұрыш 16;
// топ атауы Duet/Caption ink2. Төменгі бөлік — elevated, үстінде 1 px line, шегініс 12/16/34(қауіпсіз аймақ)/16, батырма 52, бұрыш 999.
// Бәрі бет масштабымен k (Figma 393 енге салынған; Патшаның 360 телефонында бүтіндей кішірейеді — мәтін де, шегіністер де).
// Навигация телефонда да, вебте де бір (JS) — бұрынғы жүйелік тақырып жолағы (3.1, 2026-12-06) Duet-тегі дөңгелек ‹ батырмасын сала алмайды
// және вебтегі тексеру суреттері телефондағыдан өзгеше болып шығатын. Артқа сырғыту қимылы (iOS, Android) өзгермейді.
import { type ReactNode } from 'react';
import { StyleSheet, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useTheme } from '@/theme/ThemeProvider';
import { fixed, type ColorName } from '@/theme/tokens';
import { Icon } from '@/ui/primitives/Icon';
import type { IconName } from '@/ui/primitives/iconData';
import { SaveLabel } from '@/ui/motion/Motion';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';

/** Тақырып жолағындағы оң жақ әрекет (мыс. «Баптаулар» тісті доңғалағы) */
export type NavAction = { icon: IconName; label: string; onPress: () => void; testID?: string };

/** Навигациядағы дөңгелек батырма (Figma «Артқа»/«Баптау»: 44, бұрыш 22, dSurface; белгіше 24 / 22) */
export function NavCircle({ icon, label, onPress, testID, size = 24, strokePx }: { icon: IconName; label: string; onPress: () => void; testID?: string; size?: number; strokePx?: number }) {
  const { c } = useTheme();
  const k = usePageScale();
  const d = sc(44, k);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} scaleTo={0.92}
      style={[st.center, { width: d, height: d, borderRadius: 999, backgroundColor: c.dSurface }]}>
      <Icon name={icon} size={sc(size, k)} color="ink" strokePx={strokePx} />
    </Pressable>
  );
}

export function Page({ title, lead, right, action, children, bottom, bottomGap = 10, gap = 12, top = 12, testID, scroll = true, ...rest }: { title: string; lead?: ReactNode; right?: ReactNode; action?: NavAction; children: ReactNode; bottom?: ReactNode; bottomGap?: number; gap?: number; top?: number; testID?: string; scroll?: boolean } & ScrollViewProps) {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  // Айналдырғанда (анимация №2, Патша 2026-12-01): навигацияның астында жұқа сызық пайда болады — тыныш күйде Figma-дағыдай (сызықсыз).
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.set(e.contentOffset.y); });
  const edge = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [0, 16], [0, 1], Extrapolation.CLAMP) }));
  const body = { paddingHorizontal: z(16), paddingTop: z(top), gap: z(gap) };
  return (
    <TextScale.Provider value={k}>
      <View style={{ flex: 1, backgroundColor: c.dBg, paddingTop: ins.top }} testID={testID}>
        <View style={[st.nav, { marginTop: z(2), height: z(44), paddingHorizontal: z(16), gap: z(8) }]}>
          {lead ?? <NavCircle icon="back" label={t('Артқа')} onPress={goBack} testID="nav-back" />}
          <Text type="h3" align="center" numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
          {right ?? (action ? <NavCircle icon={action.icon} label={action.label} onPress={action.onPress} testID={action.testID} size={22} /> : <View style={{ width: z(44) }} />)}
        </View>
        {/* Жылжығанда шыққан жіңішке сызық орын алмайды (теріс жиек): мазмұн Figma-дағыдай навигациядан дәл 12 төмен басталады */}
        <Animated.View pointerEvents="none" style={[{ height: StyleSheet.hairlineWidth, marginBottom: -StyleSheet.hairlineWidth, zIndex: 1, backgroundColor: c.line }, edge]} />
        {/* 3.7: пернетақта ашылғанда төменгі батырма онымен бірге көтеріледі (Android-та да), мазмұн қысқарады */}
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {scroll ? (
            <Animated.ScrollView showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[body, { paddingBottom: bottom ? z(24) : ins.bottom + z(30) }]}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" {...rest}>{children}</Animated.ScrollView>
          ) : <View style={[body, { flex: 1 }]}>{children}</View>}
          {bottom ? (
            <View style={{ paddingTop: z(12), paddingHorizontal: z(16), paddingBottom: Math.max(ins.bottom, z(34)), gap: z(bottomGap), backgroundColor: c.sheet, borderTopWidth: 1, borderTopColor: c.line }}>{bottom}</View>
          ) : null}
        </KeyboardAvoidingView>
      </View>
    </TextScale.Provider>
  );
}

// Негізгі батырма (Duet/Батырма «Негізгі»: 52, бұрыш 999, accent + dOnAccent, Duet/Button). 35-құжат 2.11: busy — үш соғатын нүкте;
// done (doneTitle берілсе) — ✓ сызылып, «Сақталды» серіппемен шығады. Өшік күйі — Figma «Картаны қосу»-дағыдай 40%.
// tone 'stage' — әрқашан қара бетте (камера рұқсаты): екі режимде де ақ батырма, қара жазу (accent күндіз қара — көрінбей қалады).
// tone 'soft' — Duet/Батырма «Қосымша» (Figma 834:9320 «Тапсырыстан бас тарту»): dSurface + ink мәтін.
export function BigButton({ title, onPress, disabled, busy, done, doneTitle, testID, tone = 'accent' }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean; done?: boolean; doneTitle?: string; testID?: string; tone?: 'accent' | 'danger' | 'soft' | 'clear' | 'stage' }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <Pressable testID={testID} disabled={disabled || busy || done} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) }}
      style={[st.center, { height: sc(52, k), borderRadius: 999, paddingHorizontal: sc(24, k), backgroundColor: tone === 'stage' ? fixed.white : tone === 'danger' ? c.dDanger : tone === 'soft' ? c.dSurface : tone === 'clear' ? 'transparent' : c.accent, opacity: disabled && !done ? 0.4 : 1 }]}>
      <SaveLabel state={done && doneTitle ? 'done' : busy ? 'busy' : 'idle'} title={title} doneTitle={doneTitle ?? title} color={tone === 'stage' ? fixed.stageInk : tone === 'soft' || tone === 'clear' ? c.ink : c.dOnAccent} role="button" />
    </Pressable>
  );
}

/** Топ/блок (Figma: dSurface; топ — бұрыш 24, жеке блок — 16) */
export function Card({ children, style, r = 24, bg = 'dSurface' }: { children: ReactNode; style?: StyleProp<ViewStyle>; r?: number; bg?: ColorName }) {
  const { c } = useTheme();
  const k = usePageScale();
  return <View style={[{ backgroundColor: c[bg], borderRadius: sc(r, k) }, style]}>{children}</View>;
}

/** Топ ішіндегі жолдар арасы (Figma: жолдың астыңғы 1 px line, толық енімен) */
export function Sep() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.line }} />;
}

/** Ескертпе (Figma «Қауіпсіздік» 834:14715 / «Ескерту» 834:16698: dSurface, бұрыш 16, шегініс 14, аралық 10; белгіше 19,8 ink2 + Duet/Caption ink2).
 *  Белгішесіз нұсқа (Figma «Түсіндірме» 834:13923: infoSoft, Duet/Body ink) — icon={null}. */
export function Note({ icon = 'gLock', children, bg = 'dSurface', tone }: { icon?: IconName | null; children: ReactNode; bg?: ColorName; tone?: 'body' }) {
  const { c } = useTheme();
  const k = usePageScale();
  return (
    <View style={{ flexDirection: 'row', gap: sc(10, k), padding: sc(14, k), borderRadius: sc(16, k), backgroundColor: c[bg] }}>
      {icon ? <Icon name={icon} size={sc(19.8, k)} color="ink2" strokePx={1.65} /> : null}
      <Text type={tone === 'body' ? 'body' : 'caption'} color={tone === 'body' ? 'ink' : 'ink2'} style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

/** Күй белгісі (Figma «Расталған», «Осы құрылғы», «−400 ₸ бонус», «Автожаңарту», «Қайтарылды»): бұрыш 999, шегініс 3/8, Duet/Micro */
export function StatusTag({ text, tone, icon, style }: { text: string; tone: 'green' | 'grey' | 'yellow' | 'violet'; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const k = usePageScale();
  const map = { green: [c.successSoft, 'success'], grey: [c.surface2, 'ink2'], yellow: [c.warningSoft, 'warning'], violet: [c.violetSoft, 'violetInk'] } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[st.tag, { backgroundColor: bg, paddingVertical: sc(3, k), paddingHorizontal: sc(8, k), gap: sc(4, k) }, style]}>
      {icon ? <Icon name={icon} size={sc(12, k)} color={fg} /> : null}
      <Text type="micro" color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

/** Топ атауы (Figma «Жеке деректер», «Растау», «Басқа кірулер»: Duet/Caption ink2, шегініссіз) */
export function Section({ children }: { children: string }) {
  return <Text type="caption" color="ink2" accessibilityRole="header">{children}</Text>;
}

export const st = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  tag: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 999, flexDirection: 'row', alignItems: 'center' },
});
