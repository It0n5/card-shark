// Loads the game's script (everything except the page start-up) into a sandbox with a
// stand-in for the page, so the rules can be exercised without a browser.
const fs = require('fs'), vm = require('vm');
function load(file) {
  const html = fs.readFileSync(file, 'utf8');
  let js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  js = js.slice(0, js.indexOf('// ─── MAIN '));
  const el = () => new Proxy(function () {}, { get: (t, k) => k === 'style' || k === 'classList' || k === 'dataset' ? el() : k === 'children' ? [] : k === Symbol.toPrimitive ? () => '' : el(), set: () => true, apply: () => el() });
  const ctx = vm.createContext({ console, setTimeout, clearTimeout, Math, JSON, Promise, Date, Number, String, Object, Array, Set, Map, Symbol, Error,
    document: { getElementById: () => el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el(), addEventListener: () => {}, removeEventListener: () => {}, body: el(), documentElement: el() },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, requestAnimationFrame: () => {}, AbortSignal: { timeout: () => undefined }, fetch: async () => { throw new Error('no network'); },
    MutationObserver: class { observe() {} }, URL, Blob: class {}, FileReader: class {} });
  vm.runInContext(js, ctx, { filename: 'card-shark.js' });
  // no waiting, no drawing
  vm.runInContext(`sleep = () => Promise.resolve(); addLogLine = (h) => { globalThis.__log.push(String(h).replace(/<[^>]+>/g,'')); }; globalThis.__log = [];
    clearLog = () => { globalThis.__log = []; }; renderStatusBar = () => {}; showAnnouncement = (t) => { globalThis.__log.push('!! ' + t); }; showProTip = () => {};`, ctx);
  const run = (code) => vm.runInContext(code, ctx);
  return { ctx, run };
}
module.exports = { load };
