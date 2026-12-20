// Нағыз карта (react-native-maps): iOS — Apple Maps (кілтсіз), Android — Google Maps (Expo Go-да кілт Expo-дікі;
// жеке жинақта Google Maps API кілті керек — 6-кезең, Secret Manager арқылы, app.json-ға жазылмайды).
// Белгілер — React көріністері (PinView). Android-та сурет жүктелгенше tracksViewChanges қосулы, сосын өшеді (өнімділік).
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';

import { PinView } from './Marker';
import { mapStyle } from './style';
import type { MapCanvasHandle, MapCanvasProps } from './types';

function regionOf(pins: { lat: number; lng: number }[]): Region {
  if (!pins.length) return { latitude: 49.8047, longitude: 73.1094, latitudeDelta: 0.05, longitudeDelta: 0.05 }; // Қарағанды орталығы
  const lats = pins.map((p) => p.lat), lngs = pins.map((p) => p.lng);
  const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  return { latitude: (a + b) / 2, longitude: (c + d) / 2, latitudeDelta: Math.max(0.01, (b - a) * 1.6), longitudeDelta: Math.max(0.01, (d - c) * 1.6) };
}

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas({ pins, selected, onSelect, me, dark, bottomInset }, ref) {
  const map = useRef<MapView>(null);
  const initial = useMemo(() => regionOf(pins), [pins.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [track, setTrack] = useState(true);
  useEffect(() => { setTrack(true); const id = setTimeout(() => setTrack(false), 800); return () => clearTimeout(id); }, [selected, pins.length]);
  useImperativeHandle(ref, () => ({
    focus: (p, zoomIn) => map.current?.animateToRegion({ latitude: p.lat, longitude: p.lng, latitudeDelta: zoomIn ? 0.012 : 0.03, longitudeDelta: zoomIn ? 0.012 : 0.03 }, 350),
  }), []);
  return (
    <MapView
      ref={map}
      testID="map-native"
      style={StyleSheet.absoluteFill}
      initialRegion={initial}
      showsUserLocation={Boolean(me)}
      showsMyLocationButton={false}
      showsPointsOfInterests={false}
      customMapStyle={Platform.OS === 'android' ? mapStyle(Boolean(dark)) : undefined} // Android: Google-дың өз орындары жасырылады
      showsCompass={false}
      toolbarEnabled={false}
      userInterfaceStyle={dark ? 'dark' : 'light'}
      mapPadding={{ top: 0, left: 0, right: 0, bottom: bottomInset }}
      onPress={(e) => { if (e.nativeEvent.action !== 'marker-press') onSelect(null); }}
    >
      {pins.map((p) => (
        <Marker key={p.slug} identifier={p.slug} coordinate={{ latitude: p.lat, longitude: p.lng }} onPress={() => onSelect(p.slug)}
          tracksViewChanges={track} zIndex={p.slug === selected ? 10 : 1} anchor={{ x: 0.5, y: 0.5 }} accessibilityLabel={p.name}>
          <PinView p={p} on={p.slug === selected} />
        </Marker>
      ))}
    </MapView>
  );
});
