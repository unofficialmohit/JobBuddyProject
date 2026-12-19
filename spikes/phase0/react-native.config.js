// Links nodejs-mobile only in "local" API mode (see scripts/api-mode.js).
// In "live" mode the native library and the embedded server are left out of the app entirely.
const fs = require('fs');
const path = require('path');

let mode = 'live';
try {
  mode = JSON.parse(fs.readFileSync(path.join(__dirname, '.api-mode.json'), 'utf8')).mode;
} catch {}

module.exports = {
  dependencies:
    mode === 'local'
      ? {}
      : { 'nodejs-mobile-react-native': { platforms: { android: null, ios: null } } },
};
