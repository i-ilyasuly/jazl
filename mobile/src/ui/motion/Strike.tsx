// Сызылған баға (ескі баға). Android-та (Fabric + жеке қаріп + бекітілген жол биіктігі) textDecorationLine кейде салынбайды —
// P30 lite, 2026-12-01: ұсыныс бетіндегі «16 000 ₸» сызылмаған. Сондықтан сызықты өзіміз саламыз.
// 2026-12-11 (Патша: «ескі бағаның үсті сызылмай қалған жайттар көп»): құрылғы суретінде («Шопан», 10 000 ₸) сызық бар, бірақ
// цифрлардың ортасынан емес, ТАБАНЫНАН өтіп тұр — астын сызғандай көрінеді. Себебі: сызық мәтін қорабының 50%-ында еді, ал
// Android-та қорап цифрлардан төмен қарай ұзарып кетуі мүмкін. Енді орнын мәтіннің өз өлшемінен аламыз (onTextLayout):
// табан сызығы − бас әріп биіктігінің жартысы = цифрлардың дәл ортасы. Өлшем келгенше (және вебте) — бұрынғыдай 50%.
import { useRef, useState } from 'react';
import { View, type LayoutChangeEvent, type TextLayoutEvent, type TextStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { roles, type ColorName, type FontSize, type Role, type Weight } from '@/theme/tokens';
import { Text } from '../primitives/Text';

/** type — Duet мәтін рөлі (мыс. 'body'): берілсе, өлшем/салмақ сол рөлден алынады (бет масштабымен k) */
export function Strike({ children, size = 15, color = 'ink3', weight = 'regular', type, testID, textStyle, exact, lineHeight }: { exact?: boolean; lineHeight?: number; children: string; size?: FontSize; color?: ColorName; weight?: Weight; type?: Role; testID?: string; textStyle?: TextStyle }) {
  const { c } = useTheme();
  const fs = type ? roles[type].size : size;
  const th = fs >= 15 ? 1.5 : 1; // сызық қалыңдығы
  const textY = useRef(0); // мәтіннің орау ішіндегі орны
  const mid = useRef<number | null>(null); // цифрлар ортасы — мәтіннің өз үстінен
  const [top, setTop] = useState<number | null>(null);
  const place = () => { if (mid.current != null) setTop(Math.round((textY.current + mid.current - th / 2) * 2) / 2); };
  const onLayout = (e: LayoutChangeEvent) => { textY.current = e.nativeEvent.layout.y; place(); };
  const onTextLayout = (e: TextLayoutEvent) => {
    const l = e.nativeEvent.lines?.[0];
    if (!l || !(l.capHeight > 0)) return;
    mid.current = l.y + l.ascender - l.capHeight / 2; // табан (y + ascender) − бас әріп биіктігінің жартысы
    place();
  };
  return (
    <View style={{ alignSelf: 'flex-start', justifyContent: 'center' }} testID={testID} accessibilityLabel={children}>
      <Text {...(type ? { type } : { size, weight, exact, lineHeight, ...(exact ? { tracking: 0 } : null) })} color={color} style={textStyle} accessibilityElementsHidden onLayout={onLayout} onTextLayout={onTextLayout}>{children}</Text>
      <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, height: th, backgroundColor: c[color] },
        top != null ? { top } : { top: '50%', marginTop: fs >= 15 ? 0 : 0.5 }]} />
    </View>
  );
}
