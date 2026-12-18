const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const output = esbuild.buildSync({
  entryPoints: [path.join(__dirname, '../src/telemetry-poller.ts')],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
}).outputFiles[0].text;

function loadPoller() {
  let nextId = 1;
  const timers = new Map();
  const cleared = [];
  const context = {
    module: { exports: {} },
    setInterval: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => {
      cleared.push(id);
      timers.delete(id);
    },
  };
  context.exports = context.module.exports;
  vm.runInNewContext(output, context);
  return { TelemetryPoller: context.module.exports.TelemetryPoller, timers, cleared };
}

test('starts polling once, ignores repeated starts, and stops cleanly', () => {
  const { TelemetryPoller, timers, cleared } = loadPoller();
  let polls = 0;
  const poller = new TelemetryPoller(1000, () => { polls += 1; });
  assert.equal(poller.running, false);
  poller.start();
  assert.equal(poller.running, true);
  assert.equal(polls, 1);
  assert.equal(timers.size, 1);
  const [entry] = [...timers.values()];
  assert.equal(entry.ms, 1000);
  poller.start();
  assert.equal(polls, 1);
  assert.equal(timers.size, 1);
  entry.fn();
  entry.fn();
  assert.equal(polls, 3);
  poller.stop();
  assert.equal(poller.running, false);
  assert.equal(timers.size, 0);
  assert.equal(cleared.length, 1);
  poller.stop();
  assert.equal(timers.size, 0);
  assert.equal(poller.running, false);
  poller.start();
  assert.equal(poller.running, true);
  assert.equal(polls, 4);
});
