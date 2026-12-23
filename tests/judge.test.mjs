import assert from "node:assert";
import { readFile } from "node:fs/promises";

const load = async (name) => {
  const source = await readFile(new URL(`../docs/${name}`, import.meta.url));
  return import(`data:text/javascript;base64,${source.toString("base64")}`);
};
const { judge } = await load("judge.js");
const { changeSpeed } = await load("speed.js");

const find = (word, start, score) => ({ word, start, end: start + 0.4, score });
const words = (finds) => finds.map(({ word }) => word);

// The first pass counts right away, but questions wait until every pass is done.
assert.deepStrictEqual(judge([[find("damn", 1, -4.5), find("shit", 3, -7)], [], []], false), {
  hits: [{ word: "damn", start: 1, end: 1.4 }],
  maybes: [],
});

// A later pass adds words, with a stricter limit.
assert.deepStrictEqual(words(judge([[], [find("shit", 3, -3)], []], false).hits), ["shit"]);
assert.deepStrictEqual(words(judge([[], [find("shit", 3, -4.5)], []], false).hits), []);

// What the first pass found stays as it is, even if a later pass is surer of something else.
const kept = judge([[find("damn", 1, -4)], [find("damned", 1.1, 0)], []], true);
assert.deepStrictEqual(kept.hits, [{ word: "damn", start: 1, end: 1.4 }]);

// Uncertain finds become a question only when the passes agree.
const three = (...scores) => scores.map((score) => (score === null ? [] : [find("shit", 3, score)]));
assert.deepStrictEqual(words(judge(three(-6, -7.5, -8), true).maybes), ["shit"]);
assert.deepStrictEqual(words(judge(three(-6, null, null), true).maybes), []);
assert.deepStrictEqual(judge(three(-2, -7, -7), true).maybes, []);

// Sound at another speed gets longer or shorter, and keeps its shape.
const wave = Float32Array.from({ length: 16000 }, (_, index) => Math.sin(index / 20));
for (const speed of [0.78, 1.14]) {
  const changed = changeSpeed(wave, speed);
  assert.strictEqual(changed.length, Math.floor(16000 / speed));
  assert.ok(changed.every((value, index) => Math.abs(value - Math.sin((index * speed) / 20)) < 0.01 || index * speed > 15997));
}
assert.strictEqual(changeSpeed(wave, 1), wave);
assert.strictEqual(changeSpeed(new Float32Array(0), 0.78).length, 0);

console.log("judge ok");
