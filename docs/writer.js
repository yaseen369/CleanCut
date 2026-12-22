// Writes the transcript from what the speech model heard.
//
// The model comes with a small extra network that remembers the words so far. It decides for each moment
// whether a new piece of a word starts there, and how many moments to move on (a "TDT" decoder).

const MEMORY = 640;
const HEARING = 512;
// More pieces than this at a single moment means the network got stuck.
const MAX_PIECES = 10;
const SPACE = "▁";

export class Writer {
  constructor(ort, memory, joiner, tokens) {
    this.ort = ort;
    this.memory = memory;
    this.joiner = joiner;
    this.tokens = tokens;
    this.blank = tokens.length - 1;
  }

  // `hearing` holds `frames` rows of HEARING numbers. Returns { word, first, last } in frames.
  async write(hearing, frames) {
    const pieces = [];
    let memory = await this.remember(this.blank);
    let piecesHere = 0;

    for (let frame = 0; frame < frames; ) {
      const scores = await this.judge(hearing.subarray(frame * HEARING, (frame + 1) * HEARING), memory.output);
      const id = getHighest(scores, 0, this.blank + 1);
      let step = getHighest(scores, this.blank + 1, scores.length) - this.blank - 1;

      if (id === this.blank) {
        step = Math.max(1, step);
      } else {
        pieces.push({ text: this.tokens[id], first: frame, last: Math.min(frames, frame + Math.max(1, step)) - 1 });
        memory = await this.remember(id, memory);
        piecesHere = step ? 0 : piecesHere + 1;
        if (piecesHere >= MAX_PIECES) {
          step = 1;
          piecesHere = 0;
        }
      }
      frame += step;
    }
    return joinPieces(pieces);
  }

  async remember(id, previous) {
    const { Tensor } = this.ort;
    const [piece, length, stateA, stateB] = this.memory.inputNames;
    const [output, , nextA, nextB] = this.memory.outputNames;
    const empty = () => new Tensor("float32", new Float32Array(MEMORY), [1, 1, MEMORY]);
    const results = await this.memory.run({
      [piece]: new Tensor("int32", Int32Array.of(id), [1, 1]),
      [length]: new Tensor("int32", Int32Array.of(1), [1]),
      [stateA]: previous?.stateA || empty(),
      [stateB]: previous?.stateB || empty(),
    });
    return { output: results[output], stateA: results[nextA], stateB: results[nextB] };
  }

  async judge(moment, memory) {
    const [hearing, remembered] = this.joiner.inputNames;
    const results = await this.joiner.run({
      [hearing]: new this.ort.Tensor("float32", moment, [1, HEARING, 1]),
      [remembered]: memory,
    });
    return results[this.joiner.outputNames[0]].data;
  }
}

function getHighest(values, start, end) {
  let highest = start;
  for (let index = start + 1; index < end; index += 1) {
    if (values[index] > values[highest]) {
      highest = index;
    }
  }
  return highest;
}

export function joinPieces(pieces) {
  const words = [];
  pieces.forEach(({ text, first, last }) => {
    if (text.startsWith(SPACE) || !words.length) {
      words.push({ word: "", first, last });
    }
    const word = words[words.length - 1];
    word.word += text.replace(SPACE, "");
    word.last = last;
  });
  return words.filter(({ word }) => word);
}
