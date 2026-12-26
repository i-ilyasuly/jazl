// D-кезең (47-құжат №24): биометрия құпиясы SecureStore-ға бірінші сақталады, сәтсіз болса серверге жіберілмейді.
const mockPost = jest.fn();
const mockSetItem = jest.fn();
const mockDeleteItem = jest.fn();
const mockPrefs = new Map<string, string>();
let mockPinToken: string | undefined = '9999999999.sig';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(n).fill(0xab),
  randomUUID: () => '11111111-2222-4333-8444-555555555555',
}));
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: async () => true,
  isEnrolledAsync: async () => true,
}));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: jest.fn(),
  setItemAsync: (...a: unknown[]) => mockSetItem(...a),
  deleteItemAsync: (...a: unknown[]) => (typeof mockDeleteItem === 'function' ? mockDeleteItem(...a) : Promise.resolve()),
}));
jest.mock('@/api', () => ({
  ApiError: class extends Error {},
  api: { post: (...a: unknown[]) => mockPost(...a) },
  onSignedOut: () => () => undefined,
}));
jest.mock('@/lib/prefs', () => ({
  prefs: {
    get: async (k: string) => mockPrefs.get(k) ?? null,
    set: async (k: string, v: string) => { mockPrefs.set(k, v); },
    remove: async (k: string) => { mockPrefs.delete(k); },
  },
}));
jest.mock('./api', () => ({
  pinHeaders: () => (mockPinToken ? { 'X-Pin-Token': mockPinToken } : {}),
  setPinToken: jest.fn(),
}));

import { enrollBio, hasBioSecret } from './bio';

describe('bio.ts (#24)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrefs.clear();
    mockPinToken = '9999999999.sig';
  });

  it('SecureStore сәтсіз болса сервер шақырылмайды және bioSet қойылмайды', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('keystore_error'));
    expect(await enrollBio()).toBe(false);
    expect(mockPost).not.toHaveBeenCalled();
    expect(await hasBioSecret()).toBe(false);
  });

  it('SecureStore сәтті болса клиент құпиясы серверге жіберіліп, bioSet=1 қойылады', async () => {
    mockSetItem.mockResolvedValueOnce(undefined);
    mockPost.mockResolvedValueOnce({ ok: true, bio: 'ab'.repeat(32) });
    expect(await enrollBio()).toBe(true);
    expect(mockSetItem.mock.invocationCallOrder[0]).toBeLessThan(mockPost.mock.invocationCallOrder[0]);
    expect(mockPost).toHaveBeenCalledWith('/v1/me/pin/bio', { bio: 'ab'.repeat(32) }, { headers: { 'X-Pin-Token': '9999999999.sig' } });
    expect(await hasBioSecret()).toBe(true);
  });

  it('сервер қате қайтарса жергілікті құпия өшіріледі және bioSet қойылмайды', async () => {
    mockSetItem.mockResolvedValueOnce(undefined);
    mockDeleteItem.mockResolvedValueOnce(undefined);
    mockPost.mockRejectedValueOnce(new Error('server_500'));
    expect(await enrollBio()).toBe(false);
    expect(mockDeleteItem).toHaveBeenCalledTimes(1);
    expect(await hasBioSecret()).toBe(false);
  });
});
