// Сәлемдесу: қосымша алғаш ашылғанда. Беттің өзі — onboarding/Stage.tsx (кіру беті де сол). Мұнда тек кіргеннен кейінгі жол.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { Stage } from '@/onboarding/Stage';

export default function Welcome() {
  const { status, finishOnboarding } = useAuth();
  const gone = useRef(false);
  const enter = useCallback(async () => {
    if (gone.current) return;
    gone.current = true;
    await finishOnboarding();
    router.replace('/'); // сәлемдесу енді жабық (Stack.Protected)
  }, [finishOnboarding]);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => { if (focused && status === 'signedIn') void enter(); }, [focused, status, enter]); // Telegram бетінен кіріп оралды
  return <Stage id="welcome" onDone={() => void enter()} onGuest={() => void enter()} />;
}
