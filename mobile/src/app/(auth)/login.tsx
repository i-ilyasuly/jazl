// Кіру: қонақ профильден «Кіру» басқанда не кіру керек әрекетте ашылады. Сәлемдесудегі бекітілген беттің өзі (Патша, 2026-12-23),
// тек адамдар тұрған суреттен басталады. Кірген соң — тұрған жеріне (next болса, сонда), «Кірмей-ақ қарап шығу» — артқа.
import { useLocalSearchParams } from 'expo-router';

import { afterSignIn } from '@/auth/flow';
import { goBack } from '@/lib/nav';
import { Stage } from '@/onboarding/Stage';
import { DarkScope } from '@/theme/ThemeProvider';

export default function Login() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  return <DarkScope><Stage id="login" first={1} next={next} onDone={() => afterSignIn(next)} onGuest={() => goBack()} /></DarkScope>;
}
