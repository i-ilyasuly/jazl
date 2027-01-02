// «Гүл» — Medeo маскоты: әр сәттің өз сахнасы (Патша бекіткен сценарийлер, 2026-12-22; Figma «Логотип · жаңа» → «Түймедақтың сипаты»).
// Екі мінезі бар: soft — жұмсақ, metal — байсалды. Файлдары фонсыз (assets/flower/*.lottie), артындағы дөңгелекті осы компонент қояды.
// Мағынасын қасындағы мәтін айтады, сондықтан экран оқығышқа көрінбейді. Reduce Motion — бір ғана тыныш кадр.
import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { fixed } from '@/theme/tokens';
import { FlowerPlayer } from './FlowerPlayer';

export type FlowerKind = 'soft' | 'metal';
export type FlowerScene = 'daily' | 'dailyDay' | 'first' | 'empty' | 'wait' | 'pack' | 'packAfterWait' | 'fail' | 'accepted' | 'gift' | 'giftOpen' | 'offline' | 'online';

/** Қосымшадағы негізгі мінез — осы жерде ғана ауысады */
export const FLOWER_KIND: FlowerKind = 'soft';

/* eslint-disable @typescript-eslint/no-require-imports -- .lottie да сурет сияқты ассет: Metro require арқылы ғана қосады */
const FILES: Record<FlowerKind, Record<FlowerScene, number>> = {
  soft: {
    daily: require('../../../assets/flower/soft_daily.lottie'), dailyDay: require('../../../assets/flower/soft_dailyday.lottie'), first: require('../../../assets/flower/soft_first.lottie'), empty: require('../../../assets/flower/soft_empty.lottie'),
    wait: require('../../../assets/flower/soft_wait.lottie'), pack: require('../../../assets/flower/soft_pack.lottie'), packAfterWait: require('../../../assets/flower/soft_packafter.lottie'),
    fail: require('../../../assets/flower/soft_fail.lottie'), accepted: require('../../../assets/flower/soft_accepted.lottie'), gift: require('../../../assets/flower/soft_gift.lottie'),
    giftOpen: require('../../../assets/flower/soft_giftopen.lottie'), offline: require('../../../assets/flower/soft_offline.lottie'), online: require('../../../assets/flower/soft_online.lottie'),
  },
  metal: {
    daily: require('../../../assets/flower/metal_daily.lottie'), dailyDay: require('../../../assets/flower/soft_dailyday.lottie'), // металдың қарасы әзірге жоқ
    first: require('../../../assets/flower/metal_first.lottie'), empty: require('../../../assets/flower/metal_empty.lottie'),
    wait: require('../../../assets/flower/metal_wait.lottie'), pack: require('../../../assets/flower/metal_pack.lottie'), packAfterWait: require('../../../assets/flower/metal_pack.lottie'),
    fail: require('../../../assets/flower/metal_fail.lottie'), accepted: require('../../../assets/flower/metal_accepted.lottie'), gift: require('../../../assets/flower/metal_gift.lottie'),
    giftOpen: require('../../../assets/flower/metal_giftopen.lottie'), offline: require('../../../assets/flower/metal_offline.lottie'), online: require('../../../assets/flower/metal_online.lottie'),
  },
};
/* eslint-enable @typescript-eslint/no-require-imports */
/** intro — бір рет ойнайтын бөліктің соңы, end — соңғы кадр (60 кадр/с), still — қимылсыз көрсетілетін кадр */
const CUT: Record<FlowerScene, { intro: number; end: number; still: number; once?: boolean }> = {
  daily: { intro: 0, end: 97, still: 96, once: true }, dailyDay: { intro: 0, end: 97, still: 96, once: true }, first: { intro: 600, end: 1051, still: 0 }, empty: { intro: 0, end: 359, still: 0 },
  wait: { intro: 36, end: 515, still: 36 }, pack: { intro: 180, end: 539, still: 180 }, packAfterWait: { intro: 180, end: 539, still: 180 },
  fail: { intro: 216, end: 575, still: 216 }, accepted: { intro: 0, end: 479, still: 100 }, gift: { intro: 120, end: 479, still: 120 },
  giftOpen: { intro: 150, end: 509, still: 150 }, offline: { intro: 102, end: 401, still: 102 }, online: { intro: 120, end: 479, still: 120 },
};
const END: Partial<Record<`${FlowerKind}_${FlowerScene}`, number>> = { metal_daily: 91 };

interface Props { scene: FlowerScene; size: number; kind?: FlowerKind; tone?: 'dark' | 'ok'; /** дөңгелектің түсі (tone орнына). useTheme-ді мұнда шақырмаймыз: гүл ашылу экранында, ThemeProvider-ден тыс та тұрады */ disc?: string; style?: StyleProp<ViewStyle>; /** дөңгелексіз, гүл бүкіл өлшемді алады (ашылу экраны) */ bare?: boolean; /** бірінші кадрда күтіп тұрсын (FlowerPlayer) */ hold?: boolean; onReady?: () => void; onEnd?: () => void }

export const Flower = memo(function Flower({ scene, size, kind = FLOWER_KIND, tone = 'dark', disc, style, bare = false, hold, onReady, onEnd }: Props) {
  const reduce = useReducedMotion();
  const cut = CUT[scene];
  const end = END[`${kind}_${scene}`] ?? cut.end;
  return (
    <View
      testID={`flower-scene-${scene}`}
      style={[s.disc, { width: size, height: size, borderRadius: bare ? 0 : size / 2, backgroundColor: bare ? undefined : disc ? disc : tone === 'ok' ? fixed.flowerOk : fixed.flowerBg }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <View style={{ width: bare ? size : size * 0.86, height: bare ? size : size * 0.86 }}>
        <FlowerPlayer key={`${kind}-${scene}`} id={`${kind}-${scene}`} source={FILES[kind][scene]} intro={cut.intro} end={end} once={cut.once} still={reduce ? Math.min(cut.still, end) : undefined} hold={hold} onReady={onReady} onEnd={onEnd} />
      </View>
    </View>
  );
});

const s = StyleSheet.create({ disc: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center', overflow: 'hidden' } });
