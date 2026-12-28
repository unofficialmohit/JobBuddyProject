// Links nodejs-mobile-react-native-reborn only in "local" API mode (scripts/api-mode.js): in live builds the Node.js
// library and the embedded server are left out of the app.
const fs = require('fs');
const path = require('path');

let mode = 'live';
try {
  mode = JSON.parse(fs.readFileSync(path.join(__dirname, '.api-mode.json'), 'utf8')).mode;
} catch {
  // no mode chosen yet: live
}

module.exports = {
  dependencies:
    mode === 'local' ? {} : { 'nodejs-mobile-react-native-reborn': { platforms: { android: null, ios: null } } },
};
