// js/version.js - the version of the files the page is running. Must equal the cache name in sw.js (`portal-shell-vNN`);
// tools/tests/version-match.mjs fails run-tests when they differ. Bump both on every front-end change.
export const APP_VERSION = 'portal-shell-v238';
// Short form for the screen: "v238".
export const versionLabel = () => APP_VERSION.replace(/^portal-shell-/, '');
