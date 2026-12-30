// ESLint (V93): apenas regras que apontam ERROS REAIS — nada de estilo.
// Principal motivo: `no-undef` garante que nenhum nome fica sem import ao dividir arquivos.
import globals from 'globals';

const erros = {
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-duplicate-case': 'error',
  'no-const-assign': 'error',
  'no-import-assign': 'error',
  'no-func-assign': 'error',
  'no-redeclare': 'error',
  'no-self-assign': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'valid-typeof': 'error',
  'use-isnan': 'error',
  'getter-return': 'error',
  'no-setter-return': 'error',
  'no-obj-calls': 'error',
  'no-invalid-regexp': 'error',
  'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }]
};

export default [
  { ignores: ['node_modules/**', 'docs/**', 'private_data/**', 'public/push/**'] },
  { files: ['public/**/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser, OneSignal: 'readonly', OneSignalDeferred: 'writable',
    // html5-qrcode é carregado sob demanda por <script> (scanner.js) e expõe estes globais.
    Html5Qrcode: 'readonly', Html5QrcodeSupportedFormats: 'readonly' } }, rules: erros },
  { files: ['public/sw.js'], languageOptions: { sourceType: 'script', globals: { ...globals.serviceworker } }, rules: erros },
  { files: ['api/**/*.js', 'scripts/**/*.{js,mjs}', 'tests/**/*.js', 'eslint.config.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } }, rules: erros },
  // Extensão de navegador (Chrome/Edge): scripts com os globais chrome.* e do navegador.
  { files: ['extensao-contagem/**/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, ...globals.webextensions } }, rules: erros }
];
