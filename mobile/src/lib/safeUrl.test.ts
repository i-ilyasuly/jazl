import { isSafeUrl } from './safeUrl';

describe('isSafeUrl (H5 · P4/P5)', () => {
  it('рұқсат етілгендер', () => {
    for (const u of ['https://epay.homebank.kz/payform/?params=x', 'homebank://pay?id=1', 'https://t.me/Mmedeo_bot', 'https://medeo-site.vercel.app/docs/terms', 'https://kaspi.kz/pay', 'https://apps.apple.com/app/id1', 'https://medeo-api-595435045772.europe-west3.run.app/files/receipts/1.pdf?e=1&s=2'])
      expect(isSafeUrl(u)).toBe(true);
  });
  it('бөгделер', () => {
    for (const u of ['http://epay.homebank.kz/', 'https://homebank.kz.evil.com/', 'https://evilhomebank.kz/', 'javascript:alert(1)', 'intent://x#Intent;end', 'https://user:p@kaspi.kz/', 'file:///etc/passwd', 'https://example.com', '', null])
      expect(isSafeUrl(u as string)).toBe(false);
  });
});
