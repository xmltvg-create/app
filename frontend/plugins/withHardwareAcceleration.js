/**
 * withHardwareAcceleration.js — Expo config plugin
 * Ensures Android WebView has hardware acceleration enabled for WebGL/MapLibre.
 *
 * Checklist this plugin enforces:
 *  - android:hardwareAccelerated="true" on <application>
 *  - android:usesCleartextTraffic="true" (for tile CDNs on older devices)
 */
const { withAndroidManifest, createRunOncePlugin } = require('@expo/config-plugins');

const withHardwareAcceleration = (config) => {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;

    // Ensure hardware acceleration at app level
    app.$['android:hardwareAccelerated'] = 'true';

    // Allow cleartext for tile CDN fallbacks (e.g. non-HTTPS OSRM on local network)
    app.$['android:usesCleartextTraffic'] = 'true';

    return cfg;
  });
};

module.exports = createRunOncePlugin(
  withHardwareAcceleration,
  'with-hardware-acceleration',
  '1.0.0'
);
