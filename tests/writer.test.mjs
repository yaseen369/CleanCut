import assert from "node:assert";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../docs/writer.js", import.meta.url));
const { Writer } = await import(`data:text/javascript;base64,${source.toString("base64")}`);

const tokens = ["▁hel", "lo", "▁you", "<blk>"];
const HEARING = 512;

class Tensor {
  constructor(type, data) {
    this.data = data;
  }
}

// Plays back a script: for each moment, the pieces to write and how many moments to move on after each.
function createWriter(script) {
  const taken = {};
  const memory = {
    inputNames: ["piece", "length", "a", "b"],
    outputNames: ["output", "lengths", "nextA", "nextB"],
    run: async () => ({ output: {}, nextA: {}, nextB: {} }),
  };
  const joiner = {
    inputNames: ["hearing", "memory"],
    outputNames: ["scores"],
    run: async ({ hearing }) => {
      const frame = hearing.data[0];
      taken[frame] = (taken[frame] ?? -1) + 1;
      const [piece, step] = script[frame]?.[taken[frame]] || ["<blk>", 1];
      const data = new Float32Array(tokens.length + 5);
      data[tokens.indexOf(piece)] = 1;
      data[tokens.length + step] = 1;
      return { scores: { data } };
    },
  };
  return new Writer({ Tensor }, memory, joiner, tokens);
}

const hear = (frames) => Float32Array.from({ length: frames * HEARING }, (_, index) => Math.floor(index / HEARING));

// Two pieces make one word, and moments that were jumped over aren't read.
assert.deepStrictEqual(await createWriter({ 1: [["▁hel", 2]], 2: [["▁you", 1]], 3: [["lo", 1]], 5: [["▁you", 2]] }).write(hear(8), 8), [
  { word: "hello", first: 1, last: 3 },
  { word: "you", first: 5, last: 6 },
]);

// Two pieces at the same moment.
assert.deepStrictEqual(await createWriter({ 0: [["▁hel", 0], ["lo", 1]] }).write(hear(2), 2), [{ word: "hello", first: 0, last: 0 }]);

// Never gets stuck, neither on pieces nor on silence.
const stuck = { 0: Array(50).fill(["lo", 0]), 1: [["<blk>", 0]] };
assert.strictEqual((await createWriter(stuck).write(hear(3), 3))[0].word, "lo".repeat(10));
assert.deepStrictEqual(await createWriter({}).write(hear(4), 4), []);

console.log("writer ok");
