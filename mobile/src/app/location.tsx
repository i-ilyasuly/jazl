// Орналасу рұқсаты (Figma 21-C): алдымен өз түсіндірмеміз (мини апп мәтіні), сосын жүйе сұрауы.
// Бас тартса — жабылады, карта бәрібір ашылады, тек қашықтық көрсетілмейді. Бір рет қана көрсетіледі.
import { useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/i18n';
import { goBack } from '@/lib/nav';
import { useLocation } from '@/location/LocationProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';

export default function LocationAsk() {
  const { c } = useTheme();
  const { t } = useT();
  const ins = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { request, markAsked, perm } = useLocation();
  // Бір рет қана жабылады: жүйе сұрауы кезінде экран қайта көрінгенде не екі рет басылса, екінші «артқа» кетпейді
  const closed = useRef(false);
  const close = () => { if (closed.current) return; closed.current = true; goBack(); };
  return (
    <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, justifyContent: 'flex-end' }]}>
      <Pressable accessibilityLabel={t('Жабу')} feedback="none" scaleTo={1} onPress={() => { markAsked(); close(); }} style={StyleSheet.absoluteFill}><View /></Pressable>
      <Animated.View entering={reduce ? undefined : SlideInDown.duration(260).easing(Easing.bezier(0.2, 0.9, 0.25, 1))} accessibilityViewIsModal
        style={[s.sheet, { backgroundColor: c.bg, paddingBottom: ins.bottom + 16 }]} testID="location-ask">
        <View style={[s.handle, { backgroundColor: c.track }]} />
        <View style={[s.icon, { backgroundColor: c.blueSoft }]}><Icon name="locate" size={30} color="blue" /></View>
        <Text size={22} weight="bold" align="center" accessibilityRole="header">{t('Орналасу рұқсаты')}</Text>
        <Text size={15} color="ink2" align="center" style={{ marginTop: -4 }}>{t('Medeo жақын маңдағы мекемелерді көрсету үшін орналасқан жеріңізді білгісі келеді.')}</Text>
        <Button title={t('Рұқсат ету')} testID="location-allow" onPress={async () => {
          // Жүйеде бұрын тыйым салынған болса, сұрау терезесі шықпайды — баптауларды ашамыз
          if (perm === 'denied') { markAsked(); void Linking.openSettings(); close(); return; }
          await request(); close();
        }} style={{ height: 53, borderRadius: 16, marginTop: 6 }} />
        <Pressable testID="location-deny" onPress={() => { markAsked(); close(); }} style={[s.deny, { backgroundColor: c.surface }]}>
          <Text size={17} weight="semibold">{t('Бас тарту')}</Text>
        </Pressable>
        <Text size={12} color="ink3" align="center">{t('Рұқсат берілмесе, қашықтық көрсетілмейді')}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 24, paddingTop: 10, gap: 14, alignItems: 'stretch' },
  handle: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 8 },
  icon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  deny: { height: 53, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
