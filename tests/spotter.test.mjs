import assert from "node:assert";
import { readFile } from "node:fs/promises";

// Loaded this way because the site's files are modules without a package.json that says so.
const source = await readFile(new URL("../docs/spotter.js", import.meta.url));
const { Spotter } = await import(`data:text/javascript;base64,${source.toString("base64")}`);

const tokens = ["▁", "▁sh", "it", "ip", "▁ass", "ist", "▁now", ".", "ed", "<blk>"];
const spotter = new Spotter(tokens);

// Each frame lists the log probabilities that matter. Everything else is very unlikely.
function hear(...frames) {
  const logits = new Float32Array(frames.length * tokens.length).fill(-20);
  frames.forEach((frame, index) => {
    Object.entries(frame).forEach(([token, value]) => {
      logits[index * tokens.length + tokens.indexOf(token)] = value;
    });
  });
  return spotter.prepare(logits, frames.length);
}

const find = (heard, ...phrases) =>
  spotter.findAll(heard, phrases.map((phrase) => spotter.compile(phrase))).map(({ word, first, last }) => [word, first, last]);

const gap = { "<blk>": 0 };

// Clearly heard.
assert.deepStrictEqual(find(hear(gap, { "▁sh": 0 }, gap, { it: 0 }, gap), "shit"), [["shit", 1, 3]]);

// Written down as "ship", but "shit" fits the sound almost as well.
const unsure = hear(gap, { "▁sh": 0 }, { ip: -0.5, it: -2 }, gap);
assert.deepStrictEqual(spotter.readWords(unsure).map(({ word }) => word), ["ship"]);
assert.deepStrictEqual(find(unsure, "shit"), [["shit", 1, 2]]);

// "ship" that sounds nothing like the curse word.
assert.deepStrictEqual(find(hear({ "▁sh": 0 }, { ip: 0, it: -14 }, gap), "shit"), []);

// Part of a longer word, a normal ending, and the next word.
assert.deepStrictEqual(find(hear({ "▁ass": 0 }, { ist: 0 }, gap), "ass"), []);
assert.deepStrictEqual(find(hear({ "▁sh": 0 }, { it: 0 }, { ed: 0 }), "shit"), [["shit", 0, 1]]);
assert.deepStrictEqual(find(hear({ "▁ass": 0 }, { "▁now": 0 }, { ".": 0 }), "ass"), [["ass", 0, 0]]);

console.log("spotter ok");
