// Қазақстан нөмірі: пайдаланушы «701 234 45 12» (10 цифр) енгізеді, сервер +77012344512 күтеді (backend normalizePhone).
// 8/7 + 10 цифр немесе +7 бар нөмір қойылса да (көшіріп қою), соңғы 10 цифр алынады.

/** Енгізілгенінен 10 цифрлық ұлттық бөлікті алу (артығы кесіледі) */
export function nationalDigits(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length === 11 && (d.startsWith('7') || d.startsWith('8'))) d = d.slice(1);
  return d.slice(0, 10);
}

/** «701 234 45 12» пішімі (теру кезінде де) */
export function formatNational(digits: string): string {
  const d = digits.slice(0, 10);
  const parts = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 8), d.slice(8, 10)].filter(Boolean);
  return parts.join(' ');
}

export const isComplete = (digits: string) => /^7\d{9}$/.test(digits);
export const toE164 = (digits: string) => `+7${digits}`;
/** Экранда көрсету: +7 701 234 45 12 */
export const displayPhone = (digits: string) => `+7 ${formatNational(digits)}`;
