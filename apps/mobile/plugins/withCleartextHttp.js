const {
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
} = require('@expo/config-plugins');

/**
 * Configures the generated Android project for reliable local APK builds:
 * 1. Enables android:usesCleartextTraffic="true" for local HTTP APIs.
 * 2. Sets debuggableVariants = [] so assembleDebug embeds the JS bundle & assets.
 * 3. Configures safe JVM / worker memory limits in gradle.properties.
 */
module.exports = function withMobileApkConfig(config) {
  const withManifest = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app?.$) {
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });

  const withGradle = withAppBuildGradle(withManifest, (cfg) => {
    const contents = cfg.modResults.contents;
    if (!contents.includes('debuggableVariants = []')) {
      cfg.modResults.contents = contents.replace(
        '// debuggableVariants = ["liteDebug", "prodDebug"]',
        '// Embed JS bundle into assembleDebug APKs for standalone device testing\n    debuggableVariants = []',
      );
    }
    return cfg;
  });

  return withGradleProperties(withGradle, (cfg) => {
    const setProp = (key, value) => {
      const existing = cfg.modResults.find((item) => item.type === 'property' && item.key === key);
      if (existing) existing.value = value;
      else cfg.modResults.push({ type: 'property', key, value });
    };
    setProp('org.gradle.jvmargs', '-Xms256m -Xmx1536m -XX:MaxMetaspaceSize=384m');
    setProp('kotlin.daemon.jvmargs', '-Xms128m -Xmx512m');
    setProp('org.gradle.workers.max', '2');
    setProp('org.gradle.parallel', 'false');
    return cfg;
  });
};
