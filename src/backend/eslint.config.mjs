// @ts-check
/**
 * ESLint flat config — Data Quality Backend
 *
 * Nguyên tắc cốt lõi (xem edit/03_yeu_cau_chat_luong_code_clean_architecture.md):
 *   - "Mũi tên phụ thuộc luôn hướng vào trong": repository/adapter → service → types/util
 *     (module phẳng — tầng nhận biết qua hậu tố tên file)
 *   - domain không được chạm framework (NestJS/Mongoose/Kafka/S3…)
 *   - Không `any` — bổ sung cho `test/zero-any.spec.ts`
 *
 * Mức độ nghiêm:
 *   - Nhóm "layer" (CA1, CA2) → `error` ngay: code hiện tại đã đạt.
 *   - Nhóm "coupling" (CA5, CA6–CA9) → `warn`: sẽ siết lên `error` ở Bước 7
 *     sau khi refactor L3a xong.
 */

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

const SRC = 'src/**/*';
const TEST = 'test/**/*';

/** Thư viện hạ tầng/framework — domain & application không được chạm trực tiếp. */
const INFRA_LIBS = [
  '@nestjs/*',
  'mongoose',
  '@aws-sdk/*',
  'kafkajs',
  'socket.io',
  'ioredis',
  'bcrypt',
  'busboy',
  'passport*',
  'express',
];

/** File persistence/adapter trong cùng module — service và types không được chạm. */
const PERSISTENCE_FILES = ['./*.repository', './*.schema', './*.adapter', './*.strategy'];

/** Import chéo module chỉ qua `../<module>` (index.ts) hoặc `../<module>/<module>.module`. */
const MM2_PATTERNS = [
  {
    regex: '^\\.\\./(?!\\.\\./)([a-z-]+)/(?!\\1\\.module$).+',
    message: 'Chỉ import module khác qua public contract `../<ten-module>`. (Modular Monolith — MM2)',
  },
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      '*.config.js',
      '*.config.mjs',
      '**/*.d.ts',
      // Script JS thuần (k6, benchmark) không thuộc TS project → không lint bằng type-aware rules.
      'test/k6/**',
      'test/benchmark/**',
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommended,

  // ── Type-aware rules ──────────────────────────────────────────────────────
  {
    files: [SRC, TEST],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.eslint.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
    },
    rules: {
      // Type safety — anh em của `noImplicitAny` và `test/zero-any.spec.ts`.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/explicit-function-return-type': 'warn',
      '@typescript-eslint/no-non-null-assertion': 'warn',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      '@typescript-eslint/no-require-imports': 'error',
      '@typescript-eslint/no-empty-object-type': 'error',
      '@typescript-eslint/no-unsafe-declaration-merging': 'error',

      // Chất lượng chung.
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-console': ['warn', { allow: ['warn', 'error', 'log'] }],
      'object-shorthand': 'warn',
      'no-implicit-coercion': 'error',
    },
  },

  // ── CA5: shared không được biết module nghiệp vụ ─────────────────────────
  // Hiện `shared/events` cần `REALTIME_PORT` (token runtime) để đẩy realtime →
  // đây là vi phạm thật, để `warn` cho tới khi Bước 4 (L3a) tách contract ra `shared/`.
  {
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'warn',
        {
          patterns: [
            {
              group: [
                '../modules/**',
                '../../modules/**',
                '../*/modules/**',
                '@/modules/**',
              ],
              message:
                'src/shared là lớp cross-cutting, không được phụ thuộc vào module nghiệp vụ cụ thể. Nên import type-only, hoặc chuyển contract sang shared/ports/.',
            },
          ],
        },
      ],
    },
  },

  // ── MM2 + CA1 + CA2: module phẳng (ADR-0003) ────────────────────────────
  // Flat config: khối sau GHI ĐÈ `no-restricted-imports` của khối trước ⇒ khối
  // hẹp hơn (CA1/CA2) phải đứng sau và gộp luôn MM2_PATTERNS.
  {
    files: ['src/modules/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: MM2_PATTERNS }] },
  },
  {
    files: ['src/modules/*/*.types.ts', 'src/modules/*/*.util.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...MM2_PATTERNS,
            {
              group: [...INFRA_LIBS, ...PERSISTENCE_FILES, './*.service', './*.loader', './*.subscriber'],
              message: 'CA1: types/util phải thuần, không phụ thuộc framework, service hay persistence.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/modules/*/*.service.ts',
      'src/modules/*/*.utils.ts',
      'src/modules/*/*.loader.ts',
      'src/modules/*/*.subscriber.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...MM2_PATTERNS,
            {
              group: [
                ...PERSISTENCE_FILES,
                'mongoose',
                '@aws-sdk/*',
                'kafkajs',
                'socket.io',
                'ioredis',
                'busboy',
              ],
              message: 'CA2: service chỉ dùng port, không import repository/schema/adapter hay thư viện hạ tầng.',
            },
          ],
        },
      ],
    },
  },

  // ── Test: nới lỏng ────────────────────────────────────────────────────────
  {
    files: [TEST, 'scripts/**/*'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      'no-console': 'off',
    },
  },

  // Luôn đặt cuối để ghi đè xung đột style với prettier.
  prettier,
);
