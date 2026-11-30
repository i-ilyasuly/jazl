import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Slides } from '@/onboarding/Slides';

export default function Welcome() {
  return (
    <>
      {/* Түсті слайд үстінде — ақ күй жолағы (Figma) */}
      <StatusBar style="light" />
      <Slides onDone={() => router.push('/language')} />
    </>
  );
}
