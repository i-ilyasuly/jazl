// «Гүл» анимациясының нативті ойнатқышы (lottie-react-native). Веб-нұсқасы — FlowerPlayer.web.tsx (веб тек орналасуды тексеруге).
// Алғашқы бөлігі (0 → intro) бір рет ойнайды, сосын intro → end шексіз қайталанады.
import LottieView from 'lottie-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

export interface FlowerPlayerProps {
  id: string;
  source: number;
  intro: number;
  end: number;
  /** бір рет ойнап, соңғы кадрда тұрады */
  once?: boolean;
  /** қимыл азайтылған телефонда көрсетілетін жалғыз кадр */
  still?: number;
  onReady?: () => void;
  onEnd?: () => void;
}

export function FlowerPlayer({ source, intro, end, once = false, still, onReady, onEnd }: FlowerPlayerProps) {
  const ref = useRef<LottieView>(null);
  const [looping, setLooping] = useState(intro === 0 && !once);
  useEffect(() => {
    if (still !== undefined) return;
    if (looping) ref.current?.play(intro, end);
    else ref.current?.play(0, once ? end : intro);
  }, [looping, intro, end, once, still]);
  return (
    <LottieView
      ref={ref}
      source={source}
      style={StyleSheet.absoluteFill}
      autoPlay={false}
      loop={looping}
      renderMode="HARDWARE"
      resizeMode="contain"
      {...(still !== undefined ? { progress: still / end } : null)}
      onAnimationLoaded={onReady}
      onAnimationFinish={(cancelled) => { if (cancelled || looping) return; if (once) onEnd?.(); else setLooping(true); }}
    />
  );
}
