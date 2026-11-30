// Тек нақты бэкендке қарсы тест (src/api/live.test.ts): таза node ортасы — шынайы fetch (jest-expo fetch-ті ауыстырады)
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/api/live.test.ts'],
  transform: { '^.+\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
