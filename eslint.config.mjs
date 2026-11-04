import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactHooks from 'eslint-plugin-react-hooks';

/** @type {import('eslint').Linter.FlatConfig[]} */
export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/.unlazy/**',
      '.agents/**',
      '.claude/**',
      '.github/**',
      '.husky/**',
      '.zap/**',
      'apps/**',
    ],
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx,ts,tsx}'],
    plugins: {
      '@typescript-eslint': tsPlugin,
      'react-hooks': reactHooks,
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off',
      'no-restricted-syntax': [
        'warn',
        {
          selector: "Identifier[name='companyCode']",
          message: "회사 코드는 DB 스키마와 통일하기 위해 'companyCode' 대신 'company_code'를 사용하세요.",
        },
        {
          selector: "Identifier[name='userId']",
          message: "유저 ID는 DB 스키마와 통일하기 위해 'userId' 대신 'user_id'를 사용하세요.",
        },
        {
          selector: "Identifier[name='createdAt']",
          message: "생성 시간은 DB 스키마와 통일하기 위해 'createdAt' 대신 'created_at'을 사용하세요.",
        },
        {
          selector: "Identifier[name='updatedAt']",
          message: "수정 시간은 DB 스키마와 통일하기 위해 'updatedAt' 대신 'updated_at'을 사용하세요.",
        },
        {
          selector: "Identifier[name='isDeleted']",
          message: "삭제 여부는 DB 스키마와 통일하기 위해 'isDeleted' 대신 'is_deleted'를 사용하세요.",
        },
      ],
    },
  },
  {
    files: [
      '**/sweep-ocr-jobs/route.ts',
      '**/aiPolicy.ts',
      '**/billingRenewalPolicy.test.ts',
      '**/demoCompanyService.ts',
      '**/providerFactory.server.ts',
      '**/codefClient.ts',
      'scripts/**',
    ],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  {
    files: [
      '**/candidates.test.ts',
      '**/BillingSettingsContent.tsx',
      '**/ProductionClientWrapper.tsx',
      '**/BillingPageContent.tsx',
      '**/CheckoutConsentBox.tsx',
      '**/WarehouseCreateModal.tsx',
    ],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },
];
