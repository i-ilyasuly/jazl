// Сынақ беті: «Гүл» сахналарының бәрі бір жерде + телефон жатық ойната ма, соны өлшейді (Патша, 2026-12-22).
// Тек сынақ жинағында (EXPO_PUBLIC_DEMO=1) Профильден ашылады; дүкен нұсқасында кіретін жер жоқ.
// Кадр уақыты UI ағынында өлшенеді (useFrameCallback) — анимация сол ағында сызылады.
import * as Clipboard from 'expo-clipboard';
import * as Device from 'expo-device';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { goBack } from '@/lib/nav';
import { startup } from '@/lib/startup';
import { NavCircle } from '@/profile/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/primitives/Button';
import { Segmented } from '@/ui/primitives/Controls';
import { Flower, FLOWER_KIND, type FlowerKind, type FlowerScene } from '@/ui/motion/Flower';
import { Pressable } from '@/ui/primitives/Pressable';
import { Text } from '@/ui/primitives/Text';

const SCENES: [FlowerScene, string][] = [
  ['daily', 'Күнде ашқанда'], ['first', 'Алғаш ашқанда'], ['empty', 'Пакет әлі жоқ'], ['wait', 'Төлемді күту'], ['pack', 'Пакет сіздікі!'], ['fail', 'Төлем өтпеді'],
  ['accepted', 'Қабылданды!'], ['gift', 'Сыйлық: ұсынады'], ['giftOpen', 'Сыйлық: қабылданды'], ['offline', 'Байланыс жоқ'], ['online', 'Байланыс келді'],
];
const KINDS: FlowerKind[] = ['soft', 'metal'];
interface Result { fps: number; slow: number; worst: number }
/** Қосымша осы жолы қалай ашылды: белгішені басқаннан бастап, секунд */
const startupLine = () => {
  const { base, ms } = startup.read(), s = (v?: number) => (v === undefined ? '–' : (v / 1000).toFixed(2).replace('.', ','));
  return `Ашылуы (${base === 'tap' ? 'басқаннан' : 'код басталғаннан'}): код ${s(ms.code)} с · гүл ${s(ms.flower)} с · дайын ${s(ms.ready)} с · кірді ${s(ms.entered)} с`;
};
const verdict = (r: Result) => (r.fps >= 50 && r.slow < 0.04 ? 'жатық' : r.fps >= 35 && r.slow < 0.15 ? 'сәл баяу' : 'қатып тұр');

export default function Flowers() {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [scene, setScene] = useState<FlowerScene>('daily');
  const [kind, setKind] = useState<FlowerKind>(FLOWER_KIND);
  const [round, setRound] = useState(0);
  const [live, setLive] = useState<Result | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [step, setStep] = useState(-1); // тексеру қай сахнада; −1 — жүріп жатқан жоқ
  const stop = useRef(false);
  const frames = useSharedValue(0), total = useSharedValue(0), slow = useSharedValue(0), worst = useSharedValue(0);
  useFrameCallback((f) => {
    const d = f.timeSincePreviousFrame;
    if (!d || d > 1500) return;
    frames.set(frames.get() + 1); total.set(total.get() + d);
    if (d > 40) slow.set(slow.get() + 1);
    if (d > worst.get()) worst.set(d);
  });
  const clear = () => { frames.set(0); total.set(0); slow.set(0); worst.set(0); };
  const read = (): Result | null => { const n = frames.get(); return n < 20 ? null : { fps: Math.round((1000 * n) / total.get()), slow: slow.get() / n, worst: Math.round(worst.get()) }; };
  useEffect(() => {
    if (step >= 0) return;
    const id = setInterval(() => { setLive(read()); clear(); }, 1000);
    return () => clearInterval(id);
  });
  useEffect(() => () => { stop.current = true; }, []);

  const run = async () => {
    if (step >= 0) { stop.current = true; return; }
    stop.current = false; setResults({}); setLive(null);
    const back = kind;
    for (let i = 0; i < SCENES.length * 2 && !stop.current; i++) {
      const [sc, k] = [SCENES[i >> 1][0], KINDS[i % 2]];
      setStep(i); setScene(sc); setKind(k); setRound((x) => x + 1);
      await new Promise((r) => setTimeout(r, 500)); clear();
      await new Promise((r) => setTimeout(r, sc === 'first' ? 6500 : 3300));
      const r = read(); if (r && !stop.current) setResults((x) => ({ ...x, [`${sc}_${k}`]: r }));
    }
    setStep(-1); setKind(back);
  };
  const copy = () => Clipboard.setStringAsync([`Гүл сахналары · ${Device.manufacturer ?? ''} ${Device.modelName ?? ''} · Android/iOS ${Device.osVersion ?? ''}`, startupLine(),
    ...SCENES.map(([sc, name]) => `${name}: ${KINDS.map((k) => { const r = results[`${sc}_${k}`]; return `${k === 'soft' ? 'жұмсақ' : 'металл'} ${r ? `${r.fps} кадр/с (${verdict(r)}, ең ұзын кідіріс ${r.worst} мс)` : '–'}`; }).join(', ')}`)].join('\n'));

  const done = Object.keys(results).length > 0 && step < 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.dBg }} testID="flowers">
      <View style={{ position: 'absolute', top: ins.top + 2, left: 16, zIndex: 2 }}><NavCircle icon="back" label="Артқа" onPress={goBack} /></View>
      <ScrollView contentContainerStyle={{ paddingTop: ins.top + 56, paddingHorizontal: 16, paddingBottom: ins.bottom + 24, gap: 16 }}>
        <Pressable onPress={() => setRound((x) => x + 1)} accessibilityRole="button" accessibilityLabel="Қайта ойнату">
          <Flower key={`${scene}-${kind}-${round}`} scene={scene} kind={kind} size={300} tone={scene === 'accepted' ? 'ok' : 'dark'} />
        </Pressable>
        <Text type="caption" color="ink2" align="center">{step >= 0 ? `Тексеріп жатыр: ${step + 1} / ${SCENES.length * 2}` : live ? `${live.fps} кадр/с, ${verdict(live)}` : 'Өлшеніп жатыр…'}</Text>
        <Text type="caption" color="ink2" align="center" testID="startup-line">{startupLine()}</Text>
        <Segmented<FlowerKind> items={[{ key: 'soft', label: 'Жұмсақ' }, { key: 'metal', label: 'Металл' }]} value={kind} onChange={setKind} />
        <Button title={step >= 0 ? 'Тоқтату' : 'Бәрін тексеру (1,5 минут)'} onPress={() => void run()} testID="flowers-run" />
        {done ? <Button title="Нәтижесін көшіру" variant="secondary" onPress={() => void copy()} /> : null}
        <View style={{ backgroundColor: c.dSurface, borderRadius: 24, overflow: 'hidden' }}>
          {SCENES.map(([sc, name]) => (
            <Pressable key={sc} onPress={() => { if (step < 0) { setScene(sc); setRound((x) => x + 1); } }} accessibilityRole="button" style={[s.row, { backgroundColor: sc === scene ? c.accentSoft : undefined }]}>
              <Text type="body" style={{ flex: 1 }}>{name}</Text>
              {KINDS.map((k) => { const r = results[`${sc}_${k}`]; return r ? <Text key={k} type="caption" color={verdict(r) === 'қатып тұр' ? 'dDanger' : 'ink2'}>{`${r.fps}`}</Text> : null; })}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 48, paddingHorizontal: 16 } });
