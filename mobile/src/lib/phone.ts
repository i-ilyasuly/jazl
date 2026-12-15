/* Қазақстан нөмірі: «+7» өріс сыртында тұрады, өріске тек 10 сан (701 234 56 78) жазылады.
   Бұрын «+7» өріс ішінде болды: 9 сан терілгенде мәтінде 10 сан жиналып, «7» тағы бір рет
   алдына қосылып кететін. Енді өріс мәтіні тек ұлттық бөлік, сондықтан ондай шатасу жоқ. */

/** Өріске жазылған мәтіннен 10 санды ұлттық бөлікті алады. prev — алдыңғы мән. */
export function nationalDigits(v: string, prev = ''): string {
  const d = v.replace(/\D/g, '');
  // Толық нөмір қойылды (+7 701…, 8 701…): ел кодын алып тастаймыз.
  // Өріс толып тұрғанда артық басылған сан ығыстырмауы үшін тек толмаған өріске қолданамыз.
  if (d.length === 11 && /^[78]/.test(d) && prev.length < 10) return d.slice(1);
  return d.slice(0, 10);
}

/** 7011234567 → «701 234 56 78» */
export const fmtNational = (d: string) => [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean).join(' ');

/** 77011234567 → «+7 701 234 56 78» */
export const fmtFull = (full: string) => `+7 ${fmtNational(full.replace(/\D/g, '').slice(1))}`.trim();

/** Figma: «+7 701 ••• 45 12» — нөмірдің ортасы жасырылады (экранды біреу көрсе де толық нөмір көрінбейді) */
export function maskPhone(p: string): string {
  const d = p.replace(/\D/g, '');
  if (d.length !== 11) return p;
  return `+${d[0]} ${d.slice(1, 4)} ••• ${d.slice(7, 9)} ${d.slice(9, 11)}`;
}
