// Medeo белгісі — бір жерде (Патша бекітті, 2026-12-22): қара фондағы қиғаш түймедақ, сары өзек.
// Figma «Логотип · жаңа (21.12)» → «Medeo/Белгі · қиғаш гүл (сары ортасы түзетілген)» (981:2029). «Гүл» сахналарының (ui/Flower) тыныш қалпы — дәл осы пішін.
// Белгіше мен ашылу экранының суреттері (assets/images): npm run brand:assets.
// • Wordmark — Duet 01 «Кіру» тақырыбы: белгіше 30 + «medeo» (Duet/H2), аралық 8, биіктігі 30.
import { View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import mark from './mark.json';
import { fixed } from '@/theme/tokens';
import { sc, usePageScale } from '@/ui/layout/scale';
import { Text } from '@/ui/primitives/Text';

const nums = (mark.core.match(/-?[\d.]+/g) ?? []).map(Number);
const mean = (odd: number) => { const v = nums.filter((_, i) => i % 2 === odd); return v.reduce((a, b) => a + b, 0) / v.length; };
/** Өзектің ортасы, mark.json бірлігімен */
export const HEART = [mean(0), mean(1)] as const;
/** Плитканың жартысы: гүл мен жиектің арасы белгішедегідей */
const HALF = mark.radius / 0.7;

/** Кішкентай белгіше: желектері ақшыл, сондықтан жарық бетте де қара плиткада тұрады */
export function Mark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`} accessibilityElementsHidden importantForAccessibility="no">
      <Defs><ClipPath id="mark-tile"><Rect x={-HALF} y={-HALF} width={2 * HALF} height={2 * HALF} rx={HALF * 0.46} /></ClipPath></Defs>
      <G clipPath="url(#mark-tile)">
        <Rect x={-HALF} y={-HALF} width={2 * HALF} height={2 * HALF} fill={fixed.flowerBg} />
        {/* Белгішедегідей: артында сол гүлдің үлкені («Гүл ішіндегі гүл», Б2), логотиптің қисаюымен, scripts/brand-assets.mjs-тегі өлшеммен */}
        <G transform={`translate(${HEART[0]} ${HEART[1]}) scale(2.55) translate(${-HEART[0]} ${-HEART[1]})`}>
          {mark.between.map((d) => <Path key={d} d={d} fill={fixed.markBig} />)}
        </G>
      </G>
      <Petals />
    </Svg>
  );
}

/** Ашылу экранындағы гүл: анимация жүктелгенше дәл сол орында тұрады (512 торы — анимация файлының торы) */
export function RestingFlower({ size, petal, off }: { size: number; petal?: string; /** сөніп тұрған желек (алынған кофе) */ off?: number }) {
  const [x, y, box] = mark.box;
  return (
    <Svg width={size} height={size} viewBox={`${x - box / 2} ${y - box / 2} ${box} ${box}`} accessibilityElementsHidden importantForAccessibility="no">
      <Petals fill={petal} off={off} />
    </Svg>
  );
}

function Petals({ fill = fixed.markPetal, off }: { fill?: string; off?: number }) {
  return (
    <G>
      {mark.petals.map((d, i) => <Path key={d} d={d} fill={fill} fillOpacity={i === off ? 0.18 : 1} />)}
      <Path d={mark.core} fill={fixed.markCore} />
    </G>
  );
}

export function Wordmark() {
  const k = usePageScale();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: sc(8, k), height: sc(30, k) }} accessibilityRole="image" accessibilityLabel="Medeo">
      <Mark size={sc(30, k)} />
      <Text type="h2">medeo</Text>
    </View>
  );
}
