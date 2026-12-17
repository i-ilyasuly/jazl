// Интро (Duet 03 v1-a) → хабарландыру (Duet 2 · 03 v2-b) → «Medeo-ны баптайық» (1 / 2) → шарттар (2 / 2) → Басты бет (қонақ ретінде).
// Күй жолағы — тақырыпқа қарай (түбірдегі StatusBar): жарықта аймақ ашық көк, сондықтан ақ жазу керек емес.
import { router } from 'expo-router';

import { Slides } from '@/onboarding/Slides';

export default function Welcome() {
  return <Slides onDone={() => router.push('/notify')} />;
}
