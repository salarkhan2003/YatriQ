const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

// Yatriq runs inside an npm-workspaces monorepo. All resolution goes through
// nodeModulesPaths (project first, workspace root second) with hierarchical
// lookup disabled — otherwise modules in the hoisted root node_modules can
// resolve the web app's newer react instead of the exact version React Native
// 0.81 bundles its renderer against, producing two React copies at runtime.
const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..', '..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

config.resolver.disableHierarchicalLookup = true;

// Limit Metro's jest-worker pool on 7-8 GB Windows machines so bundling does
// not spawn 11+ Node workers and hit V8 out-of-memory errors.
config.maxWorkers = 2;

// Exclude Gradle/Android build outputs and local Python/cache directories from
// Metro's file watcher so Windows FallbackWatcher does not fail on deep or
// transient build paths inside node_modules or apps/mobile/android.
const existingBlockList = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...existingBlockList,
  /[/\\]android[/\\](?:\.gradle|\.kotlin|build|app[/\\]build)[/\\].*/,
  /[/\\]expo-gradle-plugin[/\\].*[/\\]build[/\\].*/,
  /[/\\]\.gradle[/\\].*/,
  /[/\\](?:\.venv|\.uv-cache|\.uv-cache2|var)[/\\].*/,
];

module.exports = config;
