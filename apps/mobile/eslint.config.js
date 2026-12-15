const expoConfig = require('eslint-config-expo/flat');

// Architecture boundaries (rule 02 / ADR 0006).
// Coarse edges are enforced here; dependency-cruiser adds graph-level rules.
const boundaryRules = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['@/features/*/infrastructure/**', '**/features/*/infrastructure/**'],
          message:
            'UI and domain code must not import feature infrastructure. Use the feature public entry or a use case.',
        },
        {
          group: ['drizzle-orm', 'drizzle-orm/*', 'expo-sqlite'],
          message:
            'Database access belongs in infrastructure/. Go through a repository interface and a use case.',
        },
      ],
    },
  ],
};

module.exports = [
  ...expoConfig,
  {
    ignores: ['android/**', 'ios/**', 'dist/**', '.expo/**', 'node_modules/**', 'coverage/**', 'plugins/**', 'src/shared/infrastructure/db/migrations/**', 'babel-inline-sql.js', 'drizzle.config.ts', 'babel.config.js', 'metro.config.js', 'jest.config.js', 'jest.setup.js', 'tailwind.config.js', 'eslint.config.js'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: boundaryRules,
  },
  {
    // Composition root, infrastructure and tests are allowed to touch the database layer.
    files: [
      'src/app/**/*.{ts,tsx}',
      'src/**/infrastructure/**/*.{ts,tsx}',
      'src/**/__tests__/**/*.{ts,tsx}',
      '**/*.test.{ts,tsx}',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
];
