// Listens to a whole video by sharing its sound among several workers, so more processor cores help.
import { levelLoudness } from "./leveler.js";
import { loadModel } from "./model.js";

const SAMPLE_RATE = 16000;
// Each part also hears a little of its neighbours, so no word is cut in half.
const PART_SECONDS = 24;
const OVERLAP_SECONDS = 2;

export class Listener {
  constructor() {
    this.workers = [];
    this.phrases = [];
    this.run = 0;
    this.showLoading = () => {};
  }

  // Starts the download. Safe to call early and often: a failed download is tried again.
  prepare() {
    this.model ||= loadModel((fraction) => this.showLoading(fraction)).catch((error) => {
      this.model = null;
      throw error;
    });
    return this.model;
  }

  // Calls onLoading(fraction), onProgress(fraction) and onHeard(index, { words, hits }) along the way.
  // onHeard comes again for the same index when the list of phrases changes.
  async listen(sound, phrases, { onLoading, onProgress, onHeard }) {
    this.stop();
    const run = this.run;
    this.phrases = phrases;
    this.onHeard = onHeard;
    this.showLoading = onLoading;
    onLoading(0);
    const model = await this.prepare();
    if (run !== this.run) {
      return;
    }

    onProgress(0);
    const parts = splitSound(levelLoudness(sound));
    const total = parts.length;
    let finished = 0;
    let lastError;

    const work = async () => {
      const worker = this.startWorker();
      let part;
      try {
        await worker.ask({ type: "load", model });
        while (run === this.run && (part = parts.shift())) {
          const result = await worker.ask({ type: "listen", part, phrases: this.phrases }, [part.audio.buffer]);
          if (run !== this.run) {
            return;
          }
          onHeard(part.index, result);
          part = null;
          finished += 1;
          onProgress(finished / total);
        }
      } catch (error) {
        // A device can run out of memory. The workers that are left then share the rest.
        lastError = error;
        worker.terminate();
        this.workers = this.workers.filter((other) => other !== worker);
      }
    };

    await Promise.all(Array.from({ length: Math.min(countWorkers(), total) }, work));
    if (run === this.run && finished < total) {
      throw lastError || new Error("Speech recognition stopped working.");
    }
    if (run === this.run) {
      this.keepOneWorker();
    }
  }

  // Looks for other phrases in everything that was heard so far.
  search(phrases) {
    this.phrases = phrases;
    this.workers.forEach((worker) => worker.postMessage({ type: "search", phrases }));
  }

  stop() {
    this.run += 1;
    this.workers.forEach((worker) => worker.terminate());
    this.workers = [];
  }

  startWorker() {
    const worker = new Worker(new URL("./listener-worker.js", import.meta.url), { type: "module" });
    this.workers.push(worker);
    let answer;
    worker.ask = (message, transfer = []) =>
      new Promise((resolve, reject) => {
        answer = { resolve, reject };
        worker.postMessage(message, transfer);
      });
    worker.onmessage = ({ data }) => {
      if (data.type === "answer") {
        answer.resolve(data.result);
      } else if (data.type === "error") {
        answer.reject(new Error(data.message));
      } else if (data.type === "found") {
        data.results.forEach(({ index, hits }) => this.onHeard(index, { hits }));
      }
    };
    worker.onerror = () =>
      answer?.reject(new Error("Speech recognition couldn't start. Try a current version of Chrome, Edge or Firefox."));
    return worker;
  }

  // Everything heard moves to one small worker for later searches. The others give their memory back.
  async keepOneWorker() {
    const run = this.run;
    const old = this.workers;
    try {
      const heard = await Promise.all(old.map((worker) => worker.ask({ type: "hand over" })));
      if (run !== this.run) {
        return;
      }
      const { tokens } = await this.model;
      const keeper = this.startWorker();
      await keeper.ask({ type: "take over", tokens, parts: heard.flat() });
      this.workers = [keeper];
      old.forEach((worker) => worker.terminate());
      this.search(this.phrases);
    } catch (error) {
      console.warn("The speech workers couldn't be tidied up.", error);
    }
  }
}

function splitSound(audio) {
  const length = PART_SECONDS * SAMPLE_RATE;
  const overlap = OVERLAP_SECONDS * SAMPLE_RATE;
  const parts = [];
  for (let start = 0; start < audio.length; start += length) {
    const from = Math.max(0, start - overlap);
    parts.push({
      index: parts.length,
      audio: audio.slice(from, start + length + overlap),
      offset: from / SAMPLE_RATE,
      start: start / SAMPLE_RATE,
      end: start + length >= audio.length ? Infinity : (start + length) / SAMPLE_RATE,
    });
  }
  return parts;
}

// Every worker needs up to 0.8 GB of memory, and the page itself needs a free core.
function countWorkers() {
  const cores = navigator.hardwareConcurrency || 2;
  const memory = navigator.deviceMemory;
  const isPhone = matchMedia("(pointer: coarse)").matches;
  if (isPhone || memory < 4 || cores < 4) {
    return 1;
  }
  return memory < 8 ? 2 : 3;
}
