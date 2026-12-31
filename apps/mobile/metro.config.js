const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const root = path.resolve(__dirname, '../..');

/** zod brings its messages in 60 languages and runs them all at start; the app shows its own texts (src/i18n). */
const isZodLanguages = (from, name) => name === '../locales/index.js' && /[\\/]zod[\\/]v4[\\/]/.test(from);

/**
 * Monorepo: watch the shared package and resolve from this app's node_modules first (native modules live here),
 * then the root one (where shared's own dependencies are hoisted).
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  watchFolders: [path.join(root, 'packages/shared')],
  resolver: {
    nodeModulesPaths: [path.join(__dirname, 'node_modules'), path.join(root, 'node_modules')],
    disableHierarchicalLookup: true,
    resolveRequest: (context, name, platform) =>
      isZodLanguages(context.originModulePath, name)
        ? { type: 'empty' }
        : context.resolveRequest(context, name, platform),
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
