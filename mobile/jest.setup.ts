// Jest: нативті модульдердің жалғандары (тек тестке)
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// Reanimated 4 + Worklets: package.json → jest.resolver (ресми resolver: нативті емес нұсқалар жүктеледі)
// Gesture Handler 3 + Worklets: тест ортасында UI-runtime жоқ — getUIRuntimeHolder бос нысан қайтарады (Segmented-тегі сүйреу жесті үшін)
jest.mock('react-native-worklets', () => ({ ...jest.requireActual('react-native-worklets'), getUIRuntimeHolder: () => ({}) }));
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));
// «Гүл» анимациясының нативті ойнатқышы: тестте — бос орын
jest.mock('lottie-react-native', () => { const React = require('react'); const { View } = require('react-native'); return { __esModule: true, default: React.forwardRef((p: object, ref: unknown) => { React.useImperativeHandle(ref, () => ({ play: () => undefined, pause: () => undefined, reset: () => undefined })); return React.createElement(View, p); }) }; });
// Sign in with Apple (iOS): тестте әдепкісі қолжетімсіз (apple.test.tsx пен iOS тесттері өздері қосады)
jest.mock('expo-apple-authentication', () => ({ isAvailableAsync: jest.fn(() => Promise.resolve(false)), signInAsync: jest.fn(), AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 } }));
