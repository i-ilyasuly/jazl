// Jest: нативті модульдердің жалғандары (тек тестке)
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// Reanimated 4 + Worklets: package.json → jest.resolver (ресми resolver: нативті емес нұсқалар жүктеледі)
// Gesture Handler 3 + Worklets: тест ортасында UI-runtime жоқ — getUIRuntimeHolder бос нысан қайтарады (Segmented-тегі сүйреу жесті үшін)
jest.mock('react-native-worklets', () => ({ ...jest.requireActual('react-native-worklets'), getUIRuntimeHolder: () => ({}) }));
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));
