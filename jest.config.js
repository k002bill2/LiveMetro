/**
 * Jest Configuration for LiveMetro React Native App
 */

// LiveMetro is a Seoul-only app. Pin TZ so date/time-formatting tests are
// deterministic across local (often KST) and CI (UTC) environments.
// Why: regression on PR #60 — TZ-naive formatHHMM produced '08:00' locally
// but '23:00' in UTC, breaking congestionService.getHourlyForecast tests.
process.env.TZ = 'Asia/Seoul';

module.exports = {
  // Use jest-expo preset for React Native
  preset: 'jest-expo',

  // Setup files
  setupFilesAfterEnv: [
    '<rootDir>/src/__tests__/setup.ts',
  ],

  // Global variables for React Native
  globals: {
    __DEV__: true,
  },

  // Module name mappings
  moduleNameMapper: {
    // Path aliases
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@components/(.*)$': '<rootDir>/src/components/$1',
    '^@services/(.*)$': '<rootDir>/src/services/$1',
    '^@utils/(.*)$': '<rootDir>/src/utils/$1',
    '^@models/(.*)$': '<rootDir>/src/models/$1',
    '^@hooks/(.*)$': '<rootDir>/src/hooks/$1',
    // lucide-react-native 1.x adds package.json "exports" whose RN entry is an
    // untransformed ESM .mjs; pin Jest to the CJS build (what 0.x resolved via
    // "main"). Metro still bundles the .mjs via the "react-native" main field.
    // Resolved via Node (the "require" export condition → dist/cjs) rather than a
    // fixed <rootDir>/node_modules path, so nested worktrees that inherit a parent
    // checkout's node_modules resolve it too.
    '^lucide-react-native$': require.resolve('lucide-react-native'),
  },

  // Test patterns - exclude setup and mock files.
  // plugins/ is included on purpose: the Expo config plugin there decides
  // whether Android cleartext leaks globally, and no other gate (lint --ext,
  // tsc include, pre-commit) sees that file.
  testMatch: [
    '<rootDir>/src/**/__tests__/**/*.test.{js,jsx,ts,tsx}',
    '<rootDir>/src/**/*.(test|spec).{js,jsx,ts,tsx}',
    '<rootDir>/plugins/**/__tests__/**/*.test.{js,ts}',
    // e2e 하네스 헬퍼의 순수 단위 테스트. e2e/specs/**/*.spec.ts는 mocha 글로벌과
    // 실제 appium 세션을 요구하므로 __tests__ 디렉터리만 잡는다.
    '<rootDir>/e2e/**/__tests__/**/*.test.ts',
    // 루트 app.config.ts(Firebase 서비스 파일 분기) 단위 테스트.
    '<rootDir>/__tests__/**/*.test.ts',
  ],

  // babel-preset-expo@10 (SDK 50) treats NODE_ENV=test as "not dev" and
  // inlines process.env.EXPO_PUBLIC_* at transform time, so tests that set
  // env vars at runtime see the transform-time value (undefined).
  // preserveEnvVars is the preset's own opt-out (common.js getInlineEnvVarsEnabled).
  // Same key as react-native/jest-preset so this replaces, not adds, the transform.
  transform: {
    '^.+\\.(js|ts|tsx)$': ['babel-jest', { caller: { preserveEnvVars: true } }],
    // firebase 12's @firebase/util ESM build imports './postinstall.mjs'.
    '^.+\\.mjs$': ['babel-jest', { caller: { preserveEnvVars: true } }],
  },

  // Transform ignore patterns for React Native modules
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|firebase|@firebase)',
  ],

  // Module file extensions
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],

  // Coverage configuration
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/**/*.(test|spec).{ts,tsx}',
    '!src/models/**', // Type definitions only
  ],

  coverageReporters: ['text', 'lcov', 'json-summary', 'clover'],

  // SSOT for the PR-blocking coverage gate. Ratcheted from the initial
  // 15/20/20/20 safety net to tier-1 targets after a measured full --coverage
  // pass (stmt 84.8 / br 73.6 / fn 87.2 / lines 86.0 — all clear with headroom).
  // Do NOT raise to the 85/80/70 final targets yet: statements sits at ~84.8%,
  // so an 85 gate would fail the next run. Ratchet policy: .claude/skills/test-automation/SKILL.md.
  coverageThreshold: {
    global: {
      branches: 60,
      functions: 70,
      lines: 75,
      statements: 75,
    },
  },

  // Ignore problematic patterns
  testPathIgnorePatterns: [
    '<rootDir>/node_modules/',
    '<rootDir>/android/',
    '<rootDir>/ios/',
    '<rootDir>/src/__tests__/setup.ts',
    '<rootDir>/src/__tests__/__mocks__/',
  ],

  // Clear mocks between tests
  clearMocks: true,

  // Timeout
  testTimeout: 10000,

  // Watchman: use --no-watchman flag locally if permission issues occur
  // watchman: false,
};