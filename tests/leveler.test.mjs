import assert from "node:assert";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../docs/leveler.js", import.meta.url));
const { levelLoudness } = await import(`data:text/javascript;base64,${source.toString("base64")}`);

const RATE = 16000;
const loudness = (audio, from, to) => {
  const part = audio.subarray(from * RATE, to * RATE);
  return Math.sqrt(part.reduce((sum, value) => sum + value ** 2, 0) / part.length);
};

// 4 seconds of loud sound, then 4 seconds that are 30 times quieter.
const audio = Float32Array.from({ length: 8 * RATE }, (_, index) => Math.sin(index / 5) * (index < 4 * RATE ? 0.6 : 0.02));
const level = levelLoudness(audio);
assert.strictEqual(level.length, audio.length);
assert.ok(Math.abs(loudness(level, 1, 3) / loudness(level, 5, 7) - 1) < 0.05);

// Silence stays silent, and an empty or very short sound doesn't break it.
assert.ok(levelLoudness(new Float32Array(RATE)).every((value) => value === 0));
assert.strictEqual(levelLoudness(new Float32Array(0)).length, 0);
assert.ok(levelLoudness(Float32Array.of(0.5, -0.5)).every(Number.isFinite));

console.log("leveler ok");
