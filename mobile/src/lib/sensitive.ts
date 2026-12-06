// H5 · P3 + S7 (2026-12-06): құпия экрандар — QR / тапсырыс коды / «Кассирге көрсету» / PIN.
// Ашық тұрғанда: скриншот пен экран жазуға тыйым (Android FLAG_SECURE, iOS — жазбада бет жасырылады) және
// iOS қолданбалар тізімінде (app switcher) бет бұлдырланады. Бірнеше экран қатар ашылса — санауышпен, соңғысы жабылғанда босатылады.
import * as ScreenCapture from 'expo-screen-capture';
import { useEffect } from 'react';
import { Platform } from 'react-native';

let open = 0;
const native = Platform.OS !== 'web';

async function lock(key: string) {
  if (!native) return;
  open += 1;
  try { await ScreenCapture.preventScreenCaptureAsync(key); } catch { /* модуль жоқ (Expo Go ескі нұсқа) — жалғасады */ }
  if (Platform.OS === 'ios' && open === 1) { try { await ScreenCapture.enableAppSwitcherProtectionAsync(0.9); } catch { /* жоқ */ } }
}
async function unlock(key: string) {
  if (!native) return;
  open = Math.max(0, open - 1);
  try { await ScreenCapture.allowScreenCaptureAsync(key); } catch { /* жоқ */ }
  if (Platform.OS === 'ios' && open === 0) { try { await ScreenCapture.disableAppSwitcherProtectionAsync(); } catch { /* жоқ */ } }
}

/** Экран (не парақ) ашық тұрғанда скриншотқа тыйым. active=false — әсері жоқ (мысалы парақ жабық) */
export function useSensitive(key: string, active = true) {
  useEffect(() => {
    if (!active) return;
    void lock(key);
    return () => { void unlock(key); };
  }, [key, active]);
}
