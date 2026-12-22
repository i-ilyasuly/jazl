// Соңғы пакеттер тізімі жадта: ашылғанда басты бет серверді күтпей бірден көрсетеді, жаңасы фонда келеді (catalog/api.ts-тегі каталогтай).
// Санын сервер шешеді: пакеттен алу әрекеті әрқашан серверден өтеді. Шыққанда өшеді (prefs.clearPersonal + clearPacks).
import { prefs } from '@/lib/prefs';
import type { Pack } from './api';

let memo: Pack[] | undefined;

export async function readPacks(): Promise<Pack[] | undefined> {
  const raw = await prefs.get('packsCache').catch(() => null);
  if (!raw) return undefined;
  try { const l = JSON.parse(raw) as unknown; return Array.isArray(l) ? (l as Pack[]) : undefined; } catch { return undefined; }
}
export async function primePacks() { memo ??= await readPacks(); }
export function savePacks(l: Pack[]) { memo = l; void prefs.set('packsCache', JSON.stringify(l)); }
export const lastPacks = () => memo;
export function clearPacks() { memo = undefined; }
