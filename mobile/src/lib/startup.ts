// Қосымшаның қанша уақытта ашылғаны (мс, телефонда белгішені басқаннан бастап). Тек сынақ бетінде (/flowers) көрінеді, ешқайда жіберілмейді.
type Mark = 'code' | 'flower' | 'ready' | 'entered';
type Timing = { startTime?: number | null };

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const origin = () => {
  const t = (performance as unknown as { rnStartupTiming?: Timing }).rnStartupTiming?.startTime;
  return typeof t === 'number' && t > 0 && now() - t < 120_000 ? t : null;
};
const at: Partial<Record<Mark, number>> = {};

export const startup = {
  /** ago — неше мс бұрын болғаны (нативті қабаттан) */
  mark(m: Mark, ago = 0) { at[m] ??= now() - ago; },
  /** base: «tap» — процесс басталғаннан, «code» — JS басталғаннан (телефон басын айтпаса) */
  read(): { base: 'tap' | 'code'; ms: Partial<Record<Mark, number>> } {
    const o = origin(), zero = o ?? at.code ?? 0;
    return { base: o === null ? 'code' : 'tap', ms: Object.fromEntries(Object.entries(at).map(([k, v]) => [k, Math.round(v - zero)])) };
  },
};
startup.mark('code');
