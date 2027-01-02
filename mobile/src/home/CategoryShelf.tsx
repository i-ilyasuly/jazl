// Басты бет: санат тақтайшалары (CategoryShelf) және бөлім тақырыбы (SectionHead).
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { Kind } from '@/catalog/types';
import { useT } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { TILE_R } from '@/theme/tokens';
import { sc } from '@/ui/layout/scale';
import { Icon } from '@/ui/primitives/Icon';
import { Pressable } from '@/ui/primitives/Pressable';
import { Text } from '@/ui/primitives/Text';

// Плитка суреттері (Патша, 2026-12-01: «алыптар не істесе соны істе» — Glovo/Wolt/Яндекс сияқты жылтыр 3D иллюстрациялар, мөлдір фон)
export const TILE_ART: Record<Kind, number> = {
  food: require('../../assets/tiles/food.webp'),
  coffee: require('../../assets/tiles/coffee.webp'),
  hair: require('../../assets/tiles/hair.webp'),
};
export const KIND_LABEL: Record<Kind, string> = { food: 'Тағам', coffee: 'Кофе', hair: 'Шаштараз' };

// bg — тақтайша түсі: әдетте surface (сұрғылт бетте ақ).
// Санат суреттері 1г (Figma 548:5088, мөлдір фон): мөлдір шеттері кесілген, ені/биіктігі — экрандағы өлшемнің 3 есесі
export const CAT_ART: Record<Kind, number> = {
  food: require('../../assets/cats/food.webp'),
  coffee: require('../../assets/cats/coffee.webp'),
  hair: require('../../assets/cats/hair.webp'),
};
// Figma 547:5773 (ені 361): тақтайшаның орны (x, y), биіктігі (h) және суреттің тақтайшаға қатысты орны мен өлшемі
const SHELF: Record<Kind, { x: number; y: number; h: number; art: { left: number; top: number; width: number; height: number } }> = {
  coffee: { x: 0, y: 0, h: 57, art: { left: 24.52, top: -13, width: 104.96, height: 71.03 } },
  hair: { x: 0, y: 101, h: 57, art: { left: 37.78, top: -13.07, width: 78.5, height: 70.44 } },
  food: { x: 202, y: 0, h: 158, art: { left: -3.97, top: 13, width: 156.64, height: 148.66 } },
};
/** Санат ұяшығы, ауыспалы блок және жазылым карточкасы бірдей бұрышта (TILE_R; Патша, 2026-12-28) */
export const tileShape = (k: number) => ({ borderRadius: TILE_R * k, borderCurve: 'continuous' as const });
const SHELF_W = 361, SHELF_TILE_W = 159, SHELF_TOP = 14, SHELF_LABEL = 19; // үстіңгі орын — сурет шығатын жер; атау: 3 + 16
const SHELF_OUT = 40; // сурет тақтайшадан шыға алатын шек (Figma «Сурет (астынан кесіледі)» жақтауы)

function ShelfTile({ kind, k, count, onPick }: { kind: Kind; k: number; count: number; onPick: (k: Kind) => void }) {
  const { c } = useTheme();
  const { t, tt } = useT();
  const m = SHELF[kind];
  const h = m.h * k;
  return (
    <Pressable testID={`cat-${kind}`} accessibilityRole="button" accessibilityLabel={`${t(KIND_LABEL[kind])}, ${tt('{0} ұсыныс', [count])}`} onPress={() => onPick(kind)} scaleTo={0.97}
      style={{ position: 'absolute', left: m.x * k, top: (SHELF_TOP + m.y) * k, width: SHELF_TILE_W * k }}>
      <View testID={`cat-tile-${kind}`} style={[tileShape(k), { height: h, backgroundColor: c.dSurface }]} />
      {/* Тек астынан кеседі: жақтау тақтайшадан үстіне және екі жағына 40 шығады, асты — тақтайша жиегі */}
      <View pointerEvents="none" style={{ position: 'absolute', left: -SHELF_OUT, right: -SHELF_OUT, top: -SHELF_OUT, height: h + SHELF_OUT, overflow: 'hidden' }}>
        <Image source={CAT_ART[kind]} contentFit="fill"
          style={{ position: 'absolute', left: SHELF_OUT + m.art.left * k, top: SHELF_OUT + m.art.top * k, width: m.art.width * k, height: m.art.height * k }} />
      </View>
      <Text exact size={13} weight="medium" align="center" numberOfLines={1} style={{ marginTop: sc(3, k) }}>{t(KIND_LABEL[kind])}</Text>
    </Pressable>
  );
}

/** Басты беттің санаттары (1г). Бәрі бет масштабымен k (ені / 393 ≤ 1) өзгереді — атауы да (Duet: Figma-ның дәл кішірейтілген көшірмесі). */
export function CategoryShelf({ counts, onPick, k }: { counts: Record<Kind, number>; onPick: (k: Kind) => void; k: number }) {
  return (
    <View style={{ width: SHELF_W * k, height: (SHELF_TOP + SHELF.food.h + SHELF_LABEL) * k }} testID="home-cats">
      {(['coffee', 'hair', 'food'] as Kind[]).map((kind) => <ShelfTile key={kind} kind={kind} k={k} count={counts[kind]} onPick={onPick} />)}
    </View>
  );
}

// Сақина — тыныш (Патша, 2026-12-01: басты беттегі блоктың анимациясы алынды).
// Жұмсалған бөлігі қанық жасыл/қызыл — greenTrack/redTrack (Патша, 2026-12-10: екі рет қанықтатылды).
// Екі бөлікке бөлінген (Патша, 2026-12-12; Figma 02 «1г»): қалған бөлігі мен жұмсалған бөлігі — бөлек доғалар,
// арасында 3 pt саңылау (доға ұштары дөңгелек). Пакет толық болса — тұтас шеңбер.
const RING_R = 18, RING_W = 4, RING_GAP = 3;
const RING_LEN = 2 * Math.PI * RING_R, RING_CUT = RING_GAP + RING_W; // доғадан әр ұшынан (саңылау + дөңгелек ұш)/2 алынады

export type HeadFilter = { on: boolean; onPress: () => void; label: string; testID?: string };

// Duet: тақырып 20 Semi Bold (Figma «Ұсыныстар», стильсіз), сүзгі дөңгелегі elevated + line жиек; бәрі × k
export function SectionHead({ title, action, onAction, testID, filter, k = 1 }: { title: string; action?: string; onAction?: () => void; testID?: string; filter?: HeadFilter; k?: number }) {
  const { c } = useTheme();
  return (
    <View style={[s.head, { gap: sc(8, k), minHeight: sc(24, k) }]}>
      <Text exact size={20} weight="semibold" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {filter ? (
        <Pressable testID={filter.testID} accessibilityRole="button" accessibilityLabel={filter.label} accessibilityState={{ selected: filter.on }}
          hitSlop={4} feedback="selection" onPress={filter.onPress}
          style={[s.filterBtn, { width: sc(36, k), height: sc(36, k), borderRadius: sc(18, k), backgroundColor: filter.on ? c.ink : c.cell, borderColor: filter.on ? c.ink : c.cellLine }]}>
          <Icon name="filter" size={sc(20, k)} color={filter.on ? 'dBg' : 'ink'} />
        </Pressable>
      ) : null}
      {action ? (
        <Pressable testID={testID} onPress={onAction} style={[s.headBtn, { backgroundColor: c.cell, borderColor: c.cellLine }]}>
          <Text size={13} weight="medium">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  headBtn: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 7 },
  filterBtn: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
