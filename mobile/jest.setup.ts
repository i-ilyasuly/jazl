// Jest: нативті модульдердің жалғандары (тек тестке)
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
// Reanimated 4 + Worklets: package.json → jest.resolver (ресми resolver: нативті емес нұсқалар жүктеледі)
