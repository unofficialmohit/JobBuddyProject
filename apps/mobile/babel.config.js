const fs = require('fs');

// .env.build (written by scripts/api-mode.js) carries the chosen API mode; plain .env is the fallback
const envFile = process.env.ENVFILE ?? (fs.existsSync(`${__dirname}/.env.build`) ? '.env.build' : '.env');

module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    // must stay first: a component draws again only the parts whose values changed
    ['babel-plugin-react-compiler', { target: '19' }],
    '@babel/plugin-transform-export-namespace-from', // zod 4 uses `export * as`
    ['module:react-native-dotenv', { moduleName: '@env', path: envFile, safe: false, allowUndefined: true }],
    [
      'module-resolver',
      {
        alias: {
          '@mobile': './src',
          '@shared': '../../packages/shared/src',
        },
        extensions: ['.ts', '.tsx', '.js', '.json'],
      },
    ],
    'react-native-worklets/plugin', // must stay last
  ],
};
