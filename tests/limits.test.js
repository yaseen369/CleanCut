const assert = require("assert");

const { createLimits } = require("../backend/limits");

let time = Date.UTC(2026, 0, 1, 12);
const make = (options) =>
  createLimits({ maxConcurrent: 1, requestsPerHour: 2, dailyAudioSeconds: 100, now: () => time, ...options });

// One video at a time.
let limits = make();
assert.strictEqual(limits.enter("a").ok, true);
assert.strictEqual(limits.enter("b").status, 503);
limits.leave();
assert.strictEqual(limits.enter("b").ok, true);
limits.leave();

// Hourly limit per visitor.
assert.strictEqual(limits.enter("a").ok, true);
limits.leave();
assert.strictEqual(limits.enter("a").status, 429);
assert.strictEqual(limits.enter("b").ok, true);
limits.leave();
time += 60 * 60 * 1000 + 1;
assert.strictEqual(limits.enter("a").ok, true);
limits.leave();

// Daily audio limit shared by everyone.
limits = make();
assert.strictEqual(limits.reserveAudio(60).ok, true);
assert.strictEqual(limits.reserveAudio(60).status, 429);
assert.strictEqual(limits.reserveAudio(40).ok, true);
assert.strictEqual(limits.enter("c").status, 429);
time += 24 * 60 * 60 * 1000;
assert.strictEqual(limits.enter("c").ok, true);

// No limits when running locally.
limits = make({ maxConcurrent: Infinity, requestsPerHour: Infinity, dailyAudioSeconds: Infinity });
for (let index = 0; index < 50; index += 1) {
  assert.strictEqual(limits.enter("a").ok, true);
}
assert.strictEqual(limits.reserveAudio(1e6).ok, true);

console.log("limits ok");
