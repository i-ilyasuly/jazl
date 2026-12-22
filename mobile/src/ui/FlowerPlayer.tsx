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
  /** жүктелсін, бірақ бірінші кадрда тұрсын: астындағы «тұрған гүл» өшкен соң ғана қозғалады (екі гүл қабаттаспасын) */
  hold?: boolean;
  onReady?: () => void;
  onEnd?: () => void;
}

export function FlowerPlayer({ source, intro, end, once = false, still, hold = false, onReady, onEnd }: FlowerPlayerProps) {
  const ref = useRef<LottieView>(null);
  const [looping, setLooping] = useState(intro === 0 && !once);
  useEffect(() => {
    if (still !== undefined || hold) return;
    if (looping) ref.current?.play(intro, end);
    else ref.current?.play(0, once ? end : intro);
  }, [looping, intro, end, once, still, hold]);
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
