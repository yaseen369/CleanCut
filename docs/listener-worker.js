// Runs the speech model in the background, one part of the sound at a time.
//
// Answers "load", "listen", "hand over" and "take over" with "answer" or "error", and "search" with "found".
import * as ort from "./vendor/onnxruntime.js";
import { BANDS, getFeatures } from "./features.js";
import { changeSpeed } from "./speed.js";
import { Spotter } from "./spotter.js";
import { Writer } from "./writer.js";

const FRAME_SECONDS = 0.08;

ort.env.wasm.wasmPaths = { wasm: new URL("./vendor/ort-wasm-simd-threaded.wasm", import.meta.url).href };
ort.env.wasm.numThreads = 1;

let session;
let spotter;
let writer;
// What was heard in each part, kept so that a changed word list can be searched at once.
let parts = [];

const actions = { load, listen, "hand over": handOver, "take over": takeOver };

self.onmessage = async ({ data }) => {
  if (data.type === "search") {
    const compiled = compile(data.phrases);
    self.postMessage({
      type: "found",
      results: parts.map((part) => ({ pass: part.pass, index: part.index, hits: findHits(part, compiled) })),
    });
    return;
  }

  try {
    const { result, transfer = [] } = await actions[data.type](data);
    self.postMessage({ type: "answer", result }, transfer);
  } catch (error) {
    console.error(error);
    self.postMessage({ type: "error", message: `Speech recognition stopped working. ${error?.message || error}` });
  }
};

async function load({ model }) {
  const open = async (file) =>
    ort.InferenceSession.create(new Uint8Array(await file.arrayBuffer()), { executionProviders: ["wasm"] });
  const tokens = JSON.parse(await model.tokens.text());
  session = await open(model.hearing);
  writer = new Writer(ort, await open(model.memory), await open(model.joiner), tokens);
  spotter = new Spotter(tokens);
  return {};
}

async function listen({ task, audio, phrases }) {
  const { features, frames } = getFeatures(changeSpeed(audio, task.speed));
  const [signal, length] = session.inputNames;
  const results = await session.run({
    [signal]: new ort.Tensor("float32", features, [1, BANDS, frames]),
    [length]: new ort.Tensor("int64", BigInt64Array.of(BigInt(frames)), [1]),
  });
  const [chances, hearing] = session.outputNames.map((name) => results[name]);
  const heard = spotter.prepare(chances.data, chances.dims[1]);
  const part = { ...task, heard };
  parts.push(part);
  const result = { hits: findHits(part, compile(phrases)) };

  // Only the first pass writes the transcript.
  if (!task.pass) {
    result.words = fillGaps(await writer.write(hearing.data, hearing.dims[1]), spotter.readWords(heard))
      .map((word) => toSeconds(word, part))
      .filter((word) => isInside(word, part));
  }
  return { result };
}

function handOver() {
  const result = parts;
  parts = [];
  return { result, transfer: result.flatMap(({ heard }) => [heard.best.buffer, heard.distance.buffer]) };
}

async function takeOver({ tokens, parts: heardParts }) {
  spotter = new Spotter(JSON.parse(await tokens.text()));
  parts = heardParts;
  return {};
}

// The writer sometimes skips a mumbled word that the model did notice. Those go into the gaps.
function fillGaps(words, noticed) {
  const missing = noticed.filter(({ first, last }) => !words.some((word) => word.first <= last + 1 && word.last >= first - 1));
  return [...words, ...missing].sort((a, b) => a.first - b.first);
}

function compile(phrases) {
  return phrases.flatMap((phrase) => spotter.compileAll(phrase));
}

function findHits(part, compiled) {
  return spotter
    .findAll(part.heard, compiled)
    .map((hit) => toSeconds(hit, part))
    .filter((hit) => isInside(hit, part));
}

function toSeconds({ word, first, last, score }, { offset, speed }) {
  const seconds = FRAME_SECONDS * speed;
  return { word, start: offset + first * seconds, end: offset + (last + 1) * seconds, score };
}

// Neighbouring parts both hear the overlap. Each word belongs to the part that holds its middle.
function isInside({ start, end }, part) {
  const middle = (start + end) / 2;
  return middle >= part.start && middle < part.end;
}
