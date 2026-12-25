import { MID_DAYS, ringTone, SOON_DAYS } from './api';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

// Патша, 2026-12-25: басты беттегі сақина қалған уақытына қарай жасыл → сары → қызыл
test('сақина түсі қалған күнге қарай', () => {
  expect([SOON_DAYS, MID_DAYS]).toEqual([3, 7]);
  expect([30, 8].map(ringTone)).toEqual(['ringOk', 'ringOk']);
  expect([7, 4].map(ringTone)).toEqual(['ringMid', 'ringMid']);
  expect([3, 1, 0].map(ringTone)).toEqual(['ringLow', 'ringLow', 'ringLow']);
});
