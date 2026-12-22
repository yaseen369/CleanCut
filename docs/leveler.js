// Evens out the loudness, so that quiet speech is heard as well as the loud parts around it.
//
// The speech model judges every sound against the loudest one nearby. Without this, somebody who talks
// quietly after loud music or a shout is mostly missing from the transcript.

const SAMPLE_RATE = 16000;
const STEP = SAMPLE_RATE / 20;
// How far around each moment the loudness is measured, in steps of 0.05 seconds.
const REACH = 12;
const TARGET = 0.1;
// Keeps silence and faint hiss from being blown up without end.
const MAX_GAIN = 100;

export function levelLoudness(audio) {
  const steps = Math.ceil(audio.length / STEP);
  const energies = new Float64Array(steps + 1);
  for (let step = 0; step < steps; step += 1) {
    let sum = 0;
    const end = Math.min(audio.length, (step + 1) * STEP);
    for (let index = step * STEP; index < end; index += 1) {
      sum += audio[index] ** 2;
    }
    energies[step] = sum / STEP;
  }

  const gains = new Float64Array(steps + 1);
  for (let step = 0; step <= steps; step += 1) {
    let sum = 0;
    let count = 0;
    for (let near = Math.max(0, step - REACH); near < Math.min(steps, step + REACH); near += 1) {
      sum += energies[near];
      count += 1;
    }
    gains[step] = Math.min(MAX_GAIN, TARGET / Math.sqrt(sum / Math.max(1, count) + 1e-12));
  }

  // Glides from one gain to the next, so the change itself can't be heard.
  const result = new Float32Array(audio.length);
  for (let index = 0; index < audio.length; index += 1) {
    const step = Math.floor(index / STEP);
    const part = (index % STEP) / STEP;
    result[index] = audio[index] * (gains[step] * (1 - part) + gains[step + 1] * part);
  }
  return result;
}
