import { pathForStart, startFromUrl } from './start';

describe('бот/push кілттері → бет', () => {
  it('кілттер', () => {
    expect(pathForStart('pk_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/pack/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
    expect(pathForStart('or_0f8c3e8a-1111-4a2b-9c3d-123456789abc')).toBe('/ticket/0f8c3e8a-1111-4a2b-9c3d-123456789abc');
    expect(pathForStart('offer_doner')).toBe('/offer/doner');
    expect(pathForStart('gift_ab12cd34ef')).toBe('/gift-open/ab12cd34ef');
    expect(pathForStart('rc_100185')).toBe('/receipt/100185');
    expect(pathForStart('p_bonus')).toBe('/bonus');
    expect(pathForStart('v_home')).toBe('/');
    expect(pathForStart('pk_../../x')).toBe('/');
    expect(pathForStart('')).toBeNull();
  });
  it('сілтемеден кілт', () => {
    expect(startFromUrl('https://t.me/Mmedeo_bot?startapp=gift_ab12cd34ef')).toBe('gift_ab12cd34ef');
    expect(startFromUrl('medeo://open?start=p_savings')).toBe('p_savings');
    expect(startFromUrl('medeo://s/offer_latte')).toBe('offer_latte');
    expect(startFromUrl('/s/offer_latte')).toBe('offer_latte');
    expect(startFromUrl('medeo://pay/123')).toBeNull();
  });
});
