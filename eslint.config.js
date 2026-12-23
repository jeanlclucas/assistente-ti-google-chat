const fs = require('node:fs');
const path = require('node:path');
const js = require('@eslint/js');
const globals = require('globals');

// No Apps Script, o que um arquivo declara vale em todos os outros. A lista é lida
// dos próprios arquivos, para o ESLint apontar só o que não existe em nenhum deles.
const pastaSrc = path.join(__dirname, 'src');
const globaisDoProjeto = Object.fromEntries(
  fs.readdirSync(pastaSrc)
    .filter((nome) => nome.endsWith('.gs'))
    .flatMap((nome) => [...fs.readFileSync(path.join(pastaSrc, nome), 'utf8').matchAll(/^(?:var|function) (\w+)/gm)])
    .map(([, nome]) => [nome, 'readonly'])
);

const regras = {
  ...js.configs.recommended.rules,
  eqeqeq: 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error'
};

module.exports = [
  {
    files: ['src/**/*.gs'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        ...globaisDoProjeto,
        console: 'readonly',
        CacheService: 'readonly',
        LockService: 'readonly',
        PropertiesService: 'readonly',
        UrlFetchApp: 'readonly'
      }
    },
    rules: {
      ...regras,
      // As declarações são usadas em outros arquivos ou chamadas pelo Google Chat.
      'no-unused-vars': ['error', { vars: 'local' }],
      'no-redeclare': ['error', { builtinGlobals: false }]
    }
  },
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: regras
  }
];
