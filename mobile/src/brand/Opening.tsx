// Ашылу беті (Патша бекітті, 2026-12-22): артында үлкен желектер («Гүл ішіндегі гүл») басынан орнында тұрады — «бірден қалыпты көрінсін,
// пайда болмай»; ортадағы кішкентай гүл оянып, адамға бұрылып, қол бұлғайды, сосын үлкен желектер шетке кетіп, басты бет көрінеді. Түнде — қара бет, ақ түймедақ;
// күндіз — ақ бет, қара түймедақ (телефонның режимімен, жүйенің ашылу экранымен бір түсті).
//
// Android-та қабатты нативті код салады (modules/medeo-opening): JS жүктелмей тұрып шығады, гүлін бөлек ағын ойнатады, сондықтан астында
// басты бет салынып жатса да қатпайды (P30 lite бейнесі, 2026-12-23: Lottie негізгі ағында төрт рет 0,4–0,7 с қатқан). Бұл файл оған тек
// «дайын» дегенді айтады (Bridge). iOS-та Lottie-ді жүйенің өзі (Core Animation) ойнатады, сондықтан қабат JS-те (Layer).
//
// Ешкімді күттірмейді (Патша: «алыптар не істесе, соны істейік»):
// • Қабат түбірде, ең бірінші болып салынады: қаріп, сессия, каталог — бәрі оның АСТЫНДА, анимациямен қатар жүктеледі.
// • Қосымша дайын болса, гүл қол бұлғап үлгерген соң (GREET_MS) бет бірден ашылады; анимацияның соңын күтпейді. Басса — сол сәтте ашылады.
// • Қосымша жадта тұрса (жылы ашылу) — қабат мүлде шықпайды. Файлдары қосымшаның ішінде, интернеттен жүктелмейді.
// • Алғаш ашқан адамға сәлем осында берілмейді: гүл тұрған қалпында қара сахнаға көшеді, сәлемін сонда береді (welcome).
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { prefs } from '@/lib/prefs';
import { hideSplash } from '@/lib/splash';
import { startup } from '@/lib/startup';
import { fixed } from '@/theme/tokens';
import { nativeOpening, type MedeoOpening } from '../../modules/medeo-opening';
import { Flower } from '@/ui/motion/Flower';
import { Pressable } from '@/ui/primitives/Pressable';
import { HEART, RestingFlower } from './Logo';
import mark from './mark.json';
import { opening, useOpening } from './openingStore';

const BIG = require('../../assets/images/flower-big.png');
/** Кіші гүлдің торы, dp: scripts/brand-assets.mjs-тегі ашылу экраны суретімен бірдей */
export const OPENING_SIZE = 170;
/** Үлкен гүл суретінің қабырғасы mark.json бірлігімен (brand-assets.mjs BIG_BOX) және оның 852 биік экрандағы масштабы, dp */
const BIG_BOX = 450, BIG_SCALE = 2.25;
/** Гүл оянып, қолын бұлғап болатын сәт: содан бұрын бет ашылмайды (басса — ашылады) */
const GREET_MS = 900;
/** Анимация осыдан кеш дайын болса — онсыз ашыламыз */
const LATE_MS = 700;
/** Не болса да қабат осыдан артық тұрмайды (астындағы бет қате берсе, соны жауып қалмауы үшін) */
const MAX_MS = 6000;
const OUT_MS = 260, STAGE_MS = 320;
/** Кіші гүлдің өзегі экранның дәл ортасынан қанша ауытқиды, dp */
const SHIFT = [(HEART[0] - mark.box[0]) * (OPENING_SIZE / mark.box[2]), (HEART[1] - mark.box[1]) * (OPENING_SIZE / mark.box[2])];

let played = false;
/** Тек тест үшін: келесі ашылу «суық» болып есептелсін */
export const resetOpening = () => { played = false; opening.set('gone'); };

/** Түбірге қойылады. Суық ашылуда бір рет шығады */
export function Opening() {
  return nativeOpening ? <Bridge native={nativeOpening} /> : <JsOpening />;
}

/** Android: қабат нативті, экранда тұр. Күйін (opening-store) жүргіземіз, дайын болғанда — жібереміз */
function Bridge({ native }: { native: MedeoOpening }) {
  const [up] = useState(() => !played && native.isUp());
  const [dark] = useState(() => up && native.isDark());
  const phase = useOpening();
  useLayoutEffect(() => {
    if (!up || played) return;
    played = true;
    opening.setDark(dark);
    opening.set('hold');
    const ago = native.greetedAgo();
    if (ago >= 0) startup.mark('flower', ago);
  }, [up, dark, native]);
  useEffect(() => {
    if (phase !== 'app' && phase !== 'stage') return;
    void native.release(phase === 'stage').catch(() => undefined).then(() => { startup.mark('entered'); opening.set('gone'); });
  }, [phase, native]);
  return up && phase !== 'gone' ? <StatusBar style={dark ? 'light' : 'dark'} /> : null;
}

function JsOpening() {
  const [show] = useState(() => !played);
  const phase = useOpening();
  // Белгі тек сурет шынымен салынған соң қойылады: React бірінші салуды тастап, қайта бастаса да, қабат жоғалмайды
  useLayoutEffect(() => { if (show && !played) { played = true; opening.set('hold'); } }, [show]);
  return show && phase !== 'gone' ? <Layer /> : null;
}

function Layer() {
  const [dark] = useState(useColorScheme() === 'dark');
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const phase = useOpening();
  const [first, setFirst] = useState<boolean | null>(null); // алғаш ашқан адам ба
  const [playing, setPlaying] = useState(false);
  const started = useRef<number | null>(null);
  const [born] = useState(() => Date.now());
  const [skip, setSkip] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const out = useSharedValue(0), leave = useSharedValue(0), night = useSharedValue(dark ? 1 : 0);

  useEffect(() => {
    opening.setDark(dark);
    void prefs.get('onboarded').then((v) => setFirst(v !== '1'));
    const id = setTimeout(() => opening.set('gone'), MAX_MS);
    return () => clearTimeout(id);
  }, [dark]);

  const begin = useCallback(() => {
    if (started.current !== null) return;
    started.current = Date.now();
    startup.mark('flower');
    setPlaying(true);
  }, []);

  // Қосымша дайын → бетті ашу
  useEffect(() => {
    if (phase !== 'app' && phase !== 'stage') return;
    const done = () => { startup.mark('entered'); opening.set('gone'); };
    if (phase === 'stage') { leave.set(withTiming(1, { duration: STAGE_MS })); night.set(withTiming(1, { duration: STAGE_MS }, (ok) => { if (ok) scheduleOnRN(done); })); return; }
    const open = () => { setLeaving(true); out.set(withTiming(1, { duration: reduce ? 120 : OUT_MS, easing: Easing.bezier(0.4, 0, 0.6, 1) }, (ok) => { if (ok) scheduleOnRN(done); })); };
    // Анимация әлі басталмаса, LATE_MS-ке дейін ғана күтеміз; басталса — гүл қолын бұлғап болғанша. Басса, қимыл азайтылса, сәлем жоқ болса — бірден
    const wait = skip || reduce || first ? 0 : Math.max(0, started.current === null ? LATE_MS - (Date.now() - born) : GREET_MS - (Date.now() - started.current));
    const id = setTimeout(open, wait);
    return () => clearTimeout(id);
  }, [phase, skip, reduce, first, playing, born, night, out, leave]);

  const page = useAnimatedStyle(() => ({ opacity: 1 - out.get(), backgroundColor: interpolateColor(night.get(), [0, 1], [fixed.openDay, fixed.openNight]) }));
  const side = BIG_BOX * BIG_SCALE * Math.max(height / 852, width / 393);
  // Үлкен желектер басынан орнында (Патша); кеткенде ғана шетке жайылады. Алғаш ашқан адамда қара сахнамен бірге өшеді
  const big = useAnimatedStyle(() => ({ opacity: 1 - leave.get(), transform: [{ scale: 1 + 0.5 * out.get() }] }));
  const daySide = useAnimatedStyle(() => ({ opacity: 1 - night.get() }));
  const nightSide = useAnimatedStyle(() => ({ opacity: night.get() }));
  const fill = { position: 'absolute' as const, width: OPENING_SIZE, height: OPENING_SIZE };
  const greets = first === false && !reduce;
  return (
    <Animated.View testID="opening" onLayout={hideSplash} pointerEvents={leaving ? 'none' : 'auto'} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { zIndex: 100, overflow: 'hidden' }, page]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: side, height: side, left: width / 2 + SHIFT[0] - side / 2, top: height / 2 + SHIFT[1] - side / 2 }, big]}>
        <Image source={BIG} tintColor={dark ? fixed.openNightBig : fixed.openDayBig} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} />
      </Animated.View>
      <Pressable testID="opening-skip" onPress={() => setSkip(true)} scaleTo={1} style={s.fill}>
        <View style={{ width: OPENING_SIZE, height: OPENING_SIZE }}>
          {playing ? null : (
            <>
              {dark ? null : <Animated.View style={[fill, daySide]}><RestingFlower size={OPENING_SIZE} petal={fixed.markPetalDay} /></Animated.View>}
              <Animated.View style={[fill, nightSide]}><RestingFlower size={OPENING_SIZE} /></Animated.View>
            </>
          )}
          {greets ? <Flower bare scene={dark ? 'daily' : 'dailyDay'} size={OPENING_SIZE} hold={!playing} onReady={begin} /> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({ fill: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
