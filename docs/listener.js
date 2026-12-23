// Listens to a whole video by sharing its sound among several workers, so more processor cores help.
//
// The first pass writes the transcript and finds most words. Two more passes at other speeds then
// double-check it: a word that is hard to make out at one speed is often clear at another.
import { judge } from "./judge.js";
import { levelLoudness } from "./leveler.js";
import { loadModel } from "./model.js";

const SAMPLE_RATE = 16000;
const SPEEDS = [1, 1.14, 0.78];
// Each part also hears a little of its neighbours, so no word is cut in half.
const PART_SECONDS = 24;
const OVERLAP_SECONDS = 2;

export class Listener {
  constructor() {
    this.workers = [];
    this.phrases = [];
    this.run = 0;
    this.passes = [];
    this.isComplete = false;
    this.showLoading = () => {};
    this.report = () => {};
  }

  // Starts the download. Safe to call early and often: a failed download is tried again.
  prepare() {
    this.model ||= loadModel((fraction) => this.showLoading(fraction)).catch((error) => {
      this.model = null;
      throw error;
    });
    return this.model;
  }

  // Resolves after the first pass. The double-check goes on in the background until onChecked().
  // onHeard({ words, hits, maybes }) always gets everything known so far, also after a search.
  async listen(sound, phrases, { onLoading, onProgress, onChecking, onChecked, onHeard }) {
    this.stop();
    const run = this.run;
    this.phrases = phrases;
    this.showLoading = onLoading;
    this.report = () => onHeard(this.getFindings());
    onLoading(0);
    const model = await this.prepare();
    if (run !== this.run) {
      return;
    }

    onProgress(0);
    const audio = levelLoudness(sound);
    const parts = splitSound(audio.length);
    this.passes = SPEEDS.map(() => parts.map(() => null));
    this.isComplete = false;
    const tasks = SPEEDS.flatMap((speed, pass) => parts.map((part) => ({ ...part, pass, speed })));
    const total = tasks.length - parts.length;
    let finished = 0;
    let checked = 0;
    let lastError;

    await new Promise((resolve, reject) => {
      const work = async () => {
        const worker = this.startWorker();
        let task;
        try {
          await worker.ask({ type: "load", model });
          while (run === this.run && (task = tasks.shift())) {
            const piece = audio.slice(task.from, task.to);
            const result = await worker.ask({ type: "listen", task, audio: piece, phrases: this.phrases }, [piece.buffer]);
            if (run !== this.run) {
              return;
            }

            this.passes[task.pass][task.index] = result;
            if (task.pass) {
              checked += 1;
              this.report();
              if (finished === parts.length) {
                onChecking(checked / total);
              }
            } else {
              finished += 1;
              this.report();
              onProgress(finished / parts.length);
              if (finished === parts.length) {
                onChecking(checked / total);
                resolve();
              }
            }
            task = null;
          }
        } catch (error) {
          // A device can run out of memory. The workers that are left then share the rest.
          lastError = error;
          if (task) {
            tasks.unshift(task);
          }
          worker.terminate();
          this.workers = this.workers.filter((other) => other !== worker);
        }
      };

      Promise.all(Array.from({ length: Math.min(countWorkers(), tasks.length) }, work)).then(async () => {
        if (run !== this.run) {
          return;
        }
        if (finished < parts.length || !parts.length) {
          reject(lastError || new Error("Speech recognition stopped working."));
          return;
        }
        this.isComplete = checked === total;
        this.report();
        onChecked();
        this.keepOneWorker();
      });
    });
  }

  getFindings() {
    const words = this.passes[0].flatMap((result) => result?.words || []);
    const finds = this.passes.map((results) => results.flatMap((result) => result?.hits || []));
    return { words, ...judge(finds, this.isComplete) };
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
      } else if (data.type === "found" && data.results.length) {
        data.results.forEach(({ pass, index, hits }) => {
          this.passes[pass][index] = { ...this.passes[pass][index], hits };
        });
        this.report();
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

function splitSound(samples) {
  const length = PART_SECONDS * SAMPLE_RATE;
  const overlap = OVERLAP_SECONDS * SAMPLE_RATE;
  const parts = [];
  for (let start = 0; start < samples; start += length) {
    const from = Math.max(0, start - overlap);
    parts.push({
      index: parts.length,
      // The samples to listen to, and the seconds whose words count.
      from,
      to: Math.min(samples, start + length + overlap),
      offset: from / SAMPLE_RATE,
      start: start / SAMPLE_RATE,
      end: start + length >= samples ? Infinity : (start + length) / SAMPLE_RATE,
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
