// Сессия типтері және жадтағы қойма (RN-ге тәуелсіз — node-тестте де қолданылады)
export type Tokens = { accessToken: string; accessExpiresAt: string; refreshToken: string; refreshExpiresAt: string };

export interface TokenStore {
  load(): Promise<Tokens | null>;
  save(t: Tokens): Promise<void>;
  clear(): Promise<void>;
}

export function memoryTokenStore(initial: Tokens | null = null): TokenStore {
  let t = initial;
  return { load: async () => t, save: async (v) => { t = v; }, clear: async () => { t = null; } };
}
