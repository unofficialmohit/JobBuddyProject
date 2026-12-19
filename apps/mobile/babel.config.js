module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    '@babel/plugin-transform-export-namespace-from', // zod 4 uses `export * as`
    [
      'module:react-native-dotenv',
      { moduleName: '@env', path: process.env.ENVFILE ?? '.env', safe: false, allowUndefined: true },
    ],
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
