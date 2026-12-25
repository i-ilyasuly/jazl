import { pathForStart, startFromUrl } from './start';

describe('бот/push кілттері → бет', () => {
  it('кілттер', () => {
    expect(pathForStart('pk_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/pack/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
    expect(pathForStart('or_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/ticket/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
    expect(pathForStart('offer_doner')).toBe('/offer/doner');
    expect(pathForStart('gift_ab12cd34ef')).toBe('/gift-open/ab12cd34ef');
    expect(pathForStart('rc_100185')).toBe('/receipt/100185');
    expect(pathForStart('venue_damdi')).toBe('/venue/damdi');
    expect(pathForStart('pay_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/pay/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
    expect(pathForStart('b_a1b2c3')).toMatch(/^\/scanner\?qr=https%3A%2F%2F[^/]+%2Fb%2FA1B2C3$/); // жапсырма: сканерлегендей
    expect(pathForStart('p_help')).toBe('/help');
    expect(pathForStart('p_lang')).toBe('/profile');
    expect(pathForStart('staff_482913')).toBe('/');
    expect(pathForStart('p_bonus')).toBe('/bonus');
    expect(pathForStart('v_home')).toBe('/');
    expect(pathForStart(startFromUrl('medeo://open?start=home'))).toBe('/'); // сайт пен сервердегі «Қосымшаны ашу»
    expect(pathForStart('pk_../../x')).toBe('/');
    expect(pathForStart('')).toBeNull();
  });
  it('сілтемеден кілт', () => {
    expect(startFromUrl('https://t.me/Mmedeo_bot?startapp=gift_ab12cd34ef')).toBe('gift_ab12cd34ef');
    expect(startFromUrl('medeo://open?start=p_savings')).toBe('p_savings');
    expect(startFromUrl('medeo://s/offer_latte')).toBe('offer_latte');
    expect(startFromUrl('/s/offer_latte')).toBe('offer_latte');
    expect(startFromUrl('https://api.example.com/app/or_1')).toBe('or_1');
    expect(startFromUrl('medeo://pay/123')).toBeNull();
  });
});
