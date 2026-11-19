import globals from 'globals';
import babelParser from '@babel/eslint-parser';

export default [
  {
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        sourceType: 'module',
        ecmaVersion: 'latest',
        babelOptions: {
          plugins: [
            ['@babel/plugin-syntax-import-assertions']
          ]
        }
      },
      globals: {
        ...globals.browser,
        ...globals.node,
        THREE: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error'
    }
  }
];
