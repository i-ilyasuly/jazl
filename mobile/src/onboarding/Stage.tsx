// Medeo-ның жалғыз кіру беті (Патша таңдады, 2026-12-23; Figma «14 Сәлемдесу · үш сурет, тұрақты кіру»): алғаш ашқанда (welcome) да,
// қонақ «Кіру» басқанда (login) да дәл осы бет шығады. Бәрі бір бетте. Үстінде төрт сурет өзі ауысады,
// астындағы кіру батырмалары орнынан қозғалмайды — клиент кез келген сәтте кіре алады, ештеңені күтпейді.
//   0 — түймедақ: ашылу экранындағы гүл сол орнынан үлкейіп, «Сәлем!» деп 10 секундтық сәлемін береді;
//   1 — кофе (пакет толады) · 2 — касса (сканерлеу) · 3 — донер (қызметтер). Соңғысынан кейін REST кідіріп, түймедақтан қайта басталады.
// Фотоның сол/оң жағын түртсе — алдыңғы/келесі сурет. Reduce Motion не экран оқығыш қосулы болса — өзі ауыспайды.
// Қала әзірге біреу (Қарағанды), сондықтан сұралмайды: cities.ts-тегі ашық қала жазылады. Келісім — батырмалар астындағы жолда.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppConfig } from '@/auth/api';
import { useApple } from '@/auth/apple';
import { AppleLogo, GoogleLogo, TelegramBig } from '@/auth/brand';
import { useGoogle } from '@/auth/google';
import { useTelegram } from '@/auth/telegramLogin';
import { RestingFlower } from '@/brand/Logo';
import { OPENING_SIZE } from '@/brand/Opening';
import { useOpening } from '@/brand/openingStore';
import { useT } from '@/i18n';
import { openLegal } from '@/lib/links';
import { prefs } from '@/lib/prefs';
import { hideSplash } from '@/lib/splash';
import { CITIES } from '@/onboarding/cities';
import { LangPill, Segments } from '@/onboarding/OnboardingControls';
import { Hello, PackCard, Services, TillCards } from '@/onboarding/slides';
import { alpha, fixed } from '@/theme/tokens';
import { Flower } from '@/ui/motion/Flower';
import { Pressable } from '@/ui/primitives/Pressable';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text, TextScale } from '@/ui/primitives/Text';

/** Әр суретке берілген уақыт, мс: түймедақтың сәлемі (10 с) + суреттер (7 с-тан) */
export const SHOW = [10_400, 7000, 7000, 7000] as const;
/** Соңғы суреттен кейінгі кідіріс, сосын бәрі түймедақтан қайта басталады */
export const REST = 3000;
const TITLES = [[], ['Бір рет төлеп,', 'алты кофе алыңыз'], ['Кассада сканерлеп,', 'кофеңізді алыңыз'], ['Бірден алсаңыз,', 'арзанырақ']] as const;
/** cut — фотоның үстінен қиылатын үлесі (Figma-дағы ығысуы): аласа телефонда да адамның беті көрініп тұрады */
const PHOTOS = [
  { src: require('../../assets/onboarding/coffee.webp'), cut: 0.115 },
  { src: require('../../assets/onboarding/scan.webp'), cut: 0.034 },
  { src: require('../../assets/onboarding/doner.webp'), cut: 0.024 },
] as const;
/** Гүл еңкейіп қол бұлғағанда төменгі желегі 512 торының 476-сына жетеді: сөзге тимеуі керек */
const FOOT = 0.93;
const LIFT = 46;
const FADE = 520;

function Photo({ src, cut, on, w, h }: (typeof PHOTOS)[number] & { on: boolean; w: number; h: number }) {
  const o = useSharedValue(0);
  useEffect(() => { o.set(withTiming(on ? 1 : 0, { duration: FADE })); }, [on, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.get() }));
  const full = w * 1.5, spare = full - h; // фотолар 2:3
  const top = spare > 1 ? `${Math.round(Math.min(1, (cut * full) / spare) * 100)}%` as const : '0%';
  return <Animated.View style={[StyleSheet.absoluteFill, a]}><Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ top, left: '50%' }} transition={0} /></Animated.View>;
}

function Pill({ id, label, a11y = label, logo, big = false, busy = false, onPress }: { id: string; label: string; a11y?: string; logo: ReactNode; big?: boolean; busy?: boolean; onPress: () => void }) {
  const k = usePageScale();
  const z = (n: number) => sc(n, k);
  return (
    <Pressable testID={id} accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ busy }} disabled={busy} onPress={onPress}
      style={{ flex: big ? undefined : 1, height: z(52), borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: z(big ? 10 : 8), backgroundColor: big ? fixed.white : fixed.stagePill, opacity: busy ? 0.6 : 1 }}>
      {logo}<Text type="button" color={big ? 'dBg' : 'ink'}>{label}</Text>
    </Pressable>
  );
}

/** id — testID басы; first — қай суреттен басталады (0 — түймедақтың сәлемі); next — кірген соң ашылатын бет (Telegram-нан оралғанда) */
type Props = { id: 'welcome' | 'login'; first?: number; next?: string; onDone: () => void; onGuest: () => void };

export function Stage({ id, first = 0, next, onDone, onGuest }: Props) {
  const { t, lang } = useT();
  const { width, height, fontScale } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const k = usePageScale();
  const z = (n: number) => sc(n, k);

  // ── Кіру ──
  const auth = useAppConfig().data?.auth;
  const apple = useApple();
  const google = useGoogle();
  const tg = useTelegram();
  useEffect(() => { void prefs.get('city').then((v) => { if (!v) void prefs.set('city', CITIES.find((x) => x.open)!.key); }); }, []); // кіргенде аккаунтқа жазылады
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  // ── Гүл: ашылу экранындағы орнынан (170, экранның дәл ортасы) осы беттегі орнына ──
  const fs = Math.min(1.4, Math.max(1, fontScale));
  const bottom = Math.max(ins.bottom, z(20)) + z(12);
  const [foot, setFoot] = useState(z(330));
  const stage = height - bottom - foot; // тақырыптың үсті (Figma: 476)
  const head = ins.top + z(8);
  // «Сәлем» сөзінің жаңғырығы гүл мен жолақтың арасында тұрады: сөз тақырып орнынан LIFT-ке жоғары, гүл содан жоғары
  const fit = Math.min(1, Math.max(0.8, stage / z(440)));
  const room = stage - z(112) * fit - head - z(30);
  const size = Math.min(width - z(14), room / FOOT);
  const y = head + z(30) + Math.max(0, (room - size * FOOT) / 2);
  const grown = useSharedValue(reduce || first ? 1 : 0);
  const fromS = OPENING_SIZE / size, fromY = height / 2 - (y + size / 2);
  // Ашылу қабаты (brand/Opening.tsx) осы гүлдің дәл үстінде тұр: ол кеткенше қозғалмаймыз, сәлем соған дейін басталып кетпесін
  const clear = useOpening() === 'gone';
  const [live, setLive] = useState(first > 0);
  const arrived = useRef(false);
  const arrive = useCallback(() => {
    if (arrived.current) return;
    arrived.current = true;
    hideSplash();
    setLive(true);
    grown.set(withTiming(1, { duration: 620, easing: Easing.bezier(0.3, 0, 0.15, 1) }));
  }, [grown]);
  useEffect(() => { if (!clear) return; if (reduce) hideSplash(); const id = setTimeout(arrive, 700); return () => clearTimeout(id); }, [clear, reduce, arrive]);

  // ── Суреттердің ауысуы ──
  const [{ slide, turn }, setAt] = useState({ slide: first, turn: 0 });
  const go = useCallback((d: number) => setAt((a) => ({ slide: (a.slide + d + SHOW.length) % SHOW.length, turn: a.turn + 1 })), []);
  const [reader, setReader] = useState(false);
  useEffect(() => {
    let on = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (on) setReader(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => { on = false; sub.remove(); };
  }, []);
  const auto = live && focused && !reduce && !reader;
  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => go(1), SHOW[slide] + (slide === SHOW.length - 1 ? REST : 0));
    return () => clearTimeout(id);
  }, [auto, slide, turn, go]);
  // Гүл суреттің астында еріп біткенше тұрады; қайта келгенде сәлемін басынан береді
  const hello = slide === 0;
  const [bloom, setBloom] = useState({ on: first === 0, turn: 0 });
  useEffect(() => {
    const id = setTimeout(() => setBloom((b) => (hello ? (b.on ? b : { on: true, turn }) : { ...b, on: false })), hello ? 0 : FADE);
    return () => clearTimeout(id);
  }, [hello, turn]);
  const shown = useSharedValue(first === 0 ? 1 : 0);
  useEffect(() => { shown.set(withTiming(hello ? 1 : 0, { duration: FADE })); }, [hello, shown]);
  const flowerStyle = useAnimatedStyle(() => { const p = grown.get(); return { opacity: shown.get(), transform: [{ translateY: fromY * (1 - p) }, { scale: fromS + (1 - fromS) * p }] }; });
  const photoStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));

  const show = (delay = 0) => (reduce ? undefined : FadeIn.duration(320).delay(delay));
  const consent = t('Жалғастыру арқылы {0} мен {1} қабылдайсыз').split(/(\{[01]\})/);
  const link = (key: 'terms' | 'privacy', label: string) => <Text key={key} type="micro" color="ink" accessibilityRole="link" testID={`${id}-${key}`} onPress={() => void openLegal(lang, key)}>{label}</Text>;

  const telegram = auth?.telegram !== false;
  const primary = apple.ready ? 'apple' : google.ready ? 'google' : telegram ? 'telegram' : null;
  const compact = primary === 'apple' && google.ready && telegram;
  const applePill = <Pill key="apple" id={`${id}-apple`} big={primary === 'apple'} label={t('Apple арқылы кіру')} logo={<AppleLogo size={z(20)} color={primary === 'apple' ? fixed.black : fixed.white} />} busy={apple.busy} onPress={() => void apple.login(onDone)} />;
  const googlePill = <Pill key="google" id={`${id}-google`} big={primary === 'google'} label={compact ? 'Google' : t('Google арқылы кіру')} a11y={t('Google арқылы кіру')} logo={<GoogleLogo size={z(20)} />} busy={google.busy} onPress={() => void google.login(onDone)} />;
  const tgPill = <Pill key="telegram" id={`${id}-telegram`} big={primary === 'telegram'} label={compact ? 'Telegram' : t('Telegram арқылы кіру')} a11y={t('Telegram арқылы кіру')} logo={<TelegramBig size={z(20)} />} busy={tg.busy} onPress={() => void tg.login(next)} />;
  const secondary = [
    ...(primary !== 'google' && google.ready ? [googlePill] : []),
    ...(primary !== 'telegram' && telegram ? [tgPill] : []),
  ];

  return (
    <TextScale.Provider value={k}>
      <View style={{ flex: 1, backgroundColor: fixed.flowerBg }} testID={`${id}-${slide}`}>
        {id === 'login' && focused ? <StatusBar style="light" /> : null /* жарық тақырыпта да сағат пен батарея ақ болсын; сәлемдесуде оны _layout қояды */}
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: stage + z(46) }, photoStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {PHOTOS.map((p, i) => <Photo key={i} {...p} on={slide === i + 1} w={width} h={stage + z(46)} />)}
          <LinearGradient colors={[alpha(fixed.black, 0.62), alpha(fixed.black, 0)]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: ins.top + z(96) }} />
          <LinearGradient colors={[alpha(fixed.black, 0), alpha(fixed.black, 0.08), alpha(fixed.black, 0.58), fixed.black]} locations={[0, 0.4, 0.74, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: z(190) }} />
        </Animated.View>
        {bloom.on ? (
          <Animated.View style={[{ position: 'absolute', left: (width - size) / 2, top: y, width: size, height: size }, flowerStyle]}>
            {live ? null : <View style={StyleSheet.absoluteFill}><RestingFlower size={size} /></View>}
            {clear ? <Flower key={bloom.turn} bare scene="first" size={size} hold={!live} onReady={arrive} /> : null}
          </Animated.View>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: stage }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {/* Аласа телефонда карточкалар тақырыпқа жақындайды: адамның бетін жаппасын */}
          <PackCard on={slide === 1} y={stage - Math.min(z(162), stage * 0.36)} width={width} />
          <TillCards on={slide === 2} y={stage - Math.max(z(152), Math.min(z(208), stage * 0.44))} right={z(20)} />
          <Services on={slide === 3} width={width} height={stage} />
        </View>
        <View style={{ position: 'absolute', left: 0, right: 0, top: head + z(44), height: Math.max(0, stage - head - z(44)), flexDirection: 'row' }}>
          <Pressable testID={`${id}-prev`} accessibilityLabel={t('Алдыңғы сурет')} scaleTo={1} onPress={() => go(-1)} style={{ flex: 1 }} />
          <Pressable testID={`${id}-next`} accessibilityLabel={t('Келесі сурет')} scaleTo={1} onPress={() => go(1)} style={{ flex: 2 }} />
        </View>

        <View style={{ position: 'absolute', top: head, left: z(20), right: z(20), height: z(44), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} pointerEvents="box-none">
          {hello ? <View /> : (
            <Animated.View entering={show(120)} style={{ flexDirection: 'row', alignItems: 'center', gap: z(6) }} accessibilityRole="image" accessibilityLabel="Medeo"><RestingFlower size={z(34)} /><Text type="h2" color="ink">medeo</Text></Animated.View>
          )}
          <LangPill />
        </View>

        <View style={{ position: 'absolute', left: z(24), right: z(24), bottom }} onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - foot) > 1) setFoot(h); }}>
          <Animated.View key={slide} entering={show(60)} style={{ minHeight: z(72) * fs, justifyContent: 'center', marginHorizontal: z(-12) }}>
            {hello ? <View style={{ transform: [{ translateY: -z(LIFT) * fit }] }}><Hello fit={fit} /></View>
              : <Text type="h1" color="ink" align="center" accessibilityRole="header">{TITLES[slide].map((x) => t(x)).join('\n')}</Text>}
          </Animated.View>
          <View style={{ height: z(18) }} />
          <Segments at={slide} of={SHOW.length} ms={auto ? SHOW[slide] : 0} play={turn} />
          <View style={{ height: z(26) }} />
          {primary === 'apple' ? applePill : primary === 'google' ? googlePill : primary === 'telegram' ? tgPill : null}
          {secondary.length ? (
            <View style={{ flexDirection: 'row', gap: z(10), marginTop: z(10) }}>
              {secondary}
            </View>
          ) : null}
          <Text type="micro" color="ink3" align="center" style={{ marginTop: z(10) }}>
            {consent.map((p) => (p === '{0}' ? link('terms', t('Шарттар')) : p === '{1}' ? link('privacy', t('Құпиялылық саясатын')) : p))}
          </Text>
          <Pressable testID={`${id}-guest`} accessibilityRole="button" onPress={onGuest} style={{ alignSelf: 'center', height: z(44), marginTop: z(6), paddingHorizontal: z(16), justifyContent: 'center' }}>
            <Text type="bodyStrong" color="ink" style={{ textDecorationLine: 'underline' }}>{t('Кірмей-ақ қарап шығу')}</Text>
          </Pressable>
        </View>
      </View>
    </TextScale.Provider>
  );
}
