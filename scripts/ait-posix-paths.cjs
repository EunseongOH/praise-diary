// Preloaded only into `ait build`. The SDK names each bundle file with path.relative(), which on Windows gives
// "sources/assets\a.js"; a Linux build (and the phone) has "sources/assets/a.js". Only the separator in the returned
// name changes: Windows reads "/" paths just as well.
const path = require('node:path');
if (process.platform === 'win32') {
  const relative = path.relative;
  path.relative = (...args) => relative(...args).replaceAll(path.win32.sep, '/');
}
