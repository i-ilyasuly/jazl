import { useState } from 'react';

/** Пайдаланушының суреті (Telegram / Google сілтемесі): ашылмаса null қайтарамыз — орнына белгіше не бас әріп шығады, бос дөңгелек қалмайды */
export function usePhoto(uri?: string | null): { photo: string | null; onError: () => void } {
  const [broken, setBroken] = useState<string | null>(null);
  return { photo: uri && uri !== broken ? uri : null, onError: () => setBroken(uri ?? null) };
}
