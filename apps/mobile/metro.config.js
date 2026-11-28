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

module.exports = config;
