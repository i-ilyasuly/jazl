// Веб-нұсқа (тек web-экспорт пен Playwright тексерісі үшін): нағыз карта емес — Figma 21-A фонындағыдай стильденген тор,
// белгілер координатасы бойынша орналасады. Нағыз карта тек iOS/Android-та (MapCanvas.tsx).
import { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Pressable } from '@/ui/primitives/Pressable';
import { PinView } from './Marker';
import type { MapCanvasHandle, MapCanvasProps } from './types';
import { alpha, art, fixed } from '@/theme/tokens';

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas({ pins, selected, onSelect, me, bottomInset }, ref) {
  const { c } = useTheme();
  const [box, setBox] = useState({ w: 393, h: 852 });
  useImperativeHandle(ref, () => ({ focus: () => undefined }), []);
  const bounds = useMemo(() => {
    const pts = [...pins, ...(me ? [me] : [])];
    const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
    return { a: Math.min(...lats), b: Math.max(...lats), c: Math.min(...lngs), d: Math.max(...lngs) };
  }, [pins, me]);
  const top = 150, usable = Math.max(100, box.h - top - bottomInset - 60);
  const pos = (lat: number, lng: number) => ({
    left: 30 + ((lng - bounds.c) / Math.max(1e-6, bounds.d - bounds.c)) * (box.w - 160),
    top: top + ((bounds.b - lat) / Math.max(1e-6, bounds.b - bounds.a)) * usable,
  });
  return (
    <View testID="map-web" style={[StyleSheet.absoluteFill, { backgroundColor: c.surface2 }]} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {[170, 400, 620].map((y) => <View key={y} style={{ position: 'absolute', left: 0, right: 0, top: y, height: 14, backgroundColor: c.elevated }} />)}
      {[80, 300].map((x) => <View key={x} style={{ position: 'absolute', top: 0, bottom: 0, left: x, width: 10, backgroundColor: c.elevated }} />)}
      <Pressable accessibilityLabel="map" feedback="none" scaleTo={1} onPress={() => onSelect(null)} style={StyleSheet.absoluteFill}><View /></Pressable>
      {me ? <View style={[s.me, { ...pos(me.lat, me.lng) }]}><View style={[s.meDot, { backgroundColor: c.accent }]} /></View> : null}
      {pins.map((p) => (
        <Pressable key={p.slug} testID={`pin-${p.slug}`} accessibilityLabel={p.name} onPress={() => onSelect(p.slug)} style={[{ position: 'absolute', zIndex: p.slug === selected ? 2 : 1 }, pos(p.lat, p.lng)]}>
          <PinView p={p} on={p.slug === selected} />
        </Pressable>
      ))}
    </View>
  );
});

const s = StyleSheet.create({
  me: { position: 'absolute', width: 70, height: 70, marginLeft: -35, marginTop: -35, borderRadius: 35, backgroundColor: alpha(art.blue, 0.18), alignItems: 'center', justifyContent: 'center' },
  meDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: fixed.white },
});
