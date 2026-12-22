// Turns sound into the picture the speech model reads: 80 pitch bands, 100 times a second.
// The numbers here have to match the ones the model was trained with (NVIDIA NeMo's defaults).

const SAMPLE_RATE = 16000;
const FFT_SIZE = 512;
const WINDOW_SIZE = 400;
const HOP = 160;
const PREEMPHASIS = 0.97;
export const BANDS = 80;

const analysisWindow = createWindow();
const filters = createFilters();
const fft = createFft(FFT_SIZE);

export function getFeatures(audio) {
  const frames = Math.floor(audio.length / HOP) + 1;
  const features = new Float32Array(BANDS * frames);
  const real = new Float64Array(FFT_SIZE);
  const imaginary = new Float64Array(FFT_SIZE);
  const power = new Float64Array(FFT_SIZE / 2 + 1);

  for (let frame = 0; frame < frames; frame += 1) {
    const offset = frame * HOP - FFT_SIZE / 2;
    for (let index = 0; index < FFT_SIZE; index += 1) {
      const at = offset + index;
      const sample = at >= 0 && at < audio.length ? audio[at] - (at > 0 ? PREEMPHASIS * audio[at - 1] : 0) : 0;
      real[index] = sample * analysisWindow[index];
      imaginary[index] = 0;
    }

    fft(real, imaginary);
    for (let bin = 0; bin < power.length; bin += 1) {
      power[bin] = real[bin] ** 2 + imaginary[bin] ** 2;
    }

    filters.forEach(({ first, weights }, band) => {
      let sum = 0;
      for (let index = 0; index < weights.length; index += 1) {
        sum += power[first + index] * weights[index];
      }
      features[band * frames + frame] = Math.log(sum + 2 ** -24);
    });
  }

  normalize(features, frames);
  return { features, frames };
}

// Every band gets mean 0 and deviation 1, so quiet and loud videos look the same to the model.
function normalize(features, frames) {
  for (let band = 0; band < BANDS; band += 1) {
    const row = features.subarray(band * frames, (band + 1) * frames);
    const mean = row.reduce((sum, value) => sum + value, 0) / frames;
    const variance = row.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, frames - 1);
    const deviation = Math.sqrt(variance) + 1e-5;
    row.forEach((value, index) => {
      row[index] = (value - mean) / deviation;
    });
  }
}

function createWindow() {
  const result = new Float64Array(FFT_SIZE);
  const margin = (FFT_SIZE - WINDOW_SIZE) / 2;
  for (let index = 0; index < WINDOW_SIZE; index += 1) {
    result[margin + index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (WINDOW_SIZE - 1));
  }
  return result;
}

// Triangular filters on the mel scale (Slaney's version).
function createFilters() {
  const logStep = Math.log(6.4) / 27;
  const toMel = (hertz) => (hertz < 1000 ? (hertz * 3) / 200 : 15 + Math.log(hertz / 1000) / logStep);
  const toHertz = (mel) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp(logStep * (mel - 15)));
  const top = toMel(SAMPLE_RATE / 2);
  const points = Array.from({ length: BANDS + 2 }, (_, index) => toHertz((top * index) / (BANDS + 1)));

  return Array.from({ length: BANDS }, (_, band) => {
    const [low, center, high] = points.slice(band, band + 3);
    const weights = [];
    let first = 0;
    for (let bin = 0; bin <= FFT_SIZE / 2; bin += 1) {
      const hertz = (bin * SAMPLE_RATE) / FFT_SIZE;
      const weight = Math.min((hertz - low) / (center - low), (high - hertz) / (high - center));
      if (weight > 0) {
        first = weights.length ? first : bin;
        weights.push((weight * 2) / (high - low));
      }
    }
    return { first, weights };
  });
}

function createFft(size) {
  const bits = Math.log2(size);
  const reversed = Array.from({ length: size }, (_, index) =>
    parseInt(index.toString(2).padStart(bits, "0").split("").reverse().join(""), 2),
  );
  const cosines = Float64Array.from({ length: size / 2 }, (_, index) => Math.cos((2 * Math.PI * index) / size));
  const sines = Float64Array.from({ length: size / 2 }, (_, index) => -Math.sin((2 * Math.PI * index) / size));

  return (real, imaginary) => {
    for (let index = 0; index < size; index += 1) {
      const other = reversed[index];
      if (other > index) {
        [real[index], real[other]] = [real[other], real[index]];
        [imaginary[index], imaginary[other]] = [imaginary[other], imaginary[index]];
      }
    }

    for (let half = 1; half < size; half *= 2) {
      const step = size / (2 * half);
      for (let start = 0; start < size; start += 2 * half) {
        for (let index = 0; index < half; index += 1) {
          const even = start + index;
          const odd = even + half;
          const cosine = cosines[index * step];
          const sine = sines[index * step];
          const oddReal = real[odd] * cosine - imaginary[odd] * sine;
          const oddImaginary = real[odd] * sine + imaginary[odd] * cosine;
          real[odd] = real[even] - oddReal;
          imaginary[odd] = imaginary[even] - oddImaginary;
          real[even] += oddReal;
          imaginary[even] += oddImaginary;
        }
      }
    }
  };
}
