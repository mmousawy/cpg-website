import nextConfig from 'eslint-config-next';

const eslintConfig = [
  ...nextConfig,
  {
    settings: {
      react: {
        version: '19.2.7',
      },
    },
    rules: {
      // General formatting
      'semi': ['error', 'always'],
      'quotes': ['error', 'single', { 'avoidEscape': true }],
      'comma-dangle': ['error', 'always-multiline'],
      'indent': ['error', 2, { 'SwitchCase': 1, 'ignoredNodes': ['JSXElement', 'JSXElement *', 'JSXAttribute', 'JSXIdentifier', 'JSXNamespacedName', 'JSXMemberExpression', 'JSXSpreadAttribute', 'JSXExpressionContainer', 'JSXOpeningElement', 'JSXClosingElement', 'JSXFragment', 'JSXOpeningFragment', 'JSXClosingFragment', 'JSXText', 'JSXEmptyExpression', 'JSXSpreadChild', 'ConditionalExpression'] }],
      'no-trailing-spaces': 'error',
      'eol-last': ['error', 'always'],

      // JSX formatting - props on newlines
      // If element has 1+ props, first prop on new line
      'react/jsx-first-prop-new-line': ['error', 'always'],
      // Max 1 prop per line always
      'react/jsx-max-props-per-line': ['error', { 'maximum': 1, 'when': 'always' }],
      'react/jsx-closing-bracket-location': ['error', 'line-aligned'],
      'react/jsx-indent-props': ['error', 2],
      // Indent JSX children
      'react/jsx-indent': ['error', 2, { 'checkAttributes': true, 'indentLogicalExpressions': true }],
      // Disabled: currently crashes with ESLint 10 due to plugin API incompatibility.
      // Re-enable after eslint-plugin-react releases a compatible fix.
      'react/jsx-one-expression-per-line': 'off',

      // React Compiler plugin (eslint-config-next) flags existing patterns as errors.
      // Keep them visible; they must not fail CI until those call sites are rewritten.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    ignores: ['src/app/api/**', 'src/lib/og.ts', 'src/lib/accountDeletion/**', 'src/lib/admin/**', 'src/lib/test/**'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.property.name=/^(upload|update|remove|move|copy)$/][callee.object.callee.property.name='from'][callee.object.callee.object.property.name='storage']",
        message: 'Do not mutate Supabase Storage from the browser. Use a service-role API route such as /api/photos/upload or /api/photos/delete.',
      }],
    },
  },
];

export default eslintConfig;
