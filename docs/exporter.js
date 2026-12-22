// Writes a copy of the video with the censored moments covered.
// The picture is copied as it is where possible; only the sound is encoded again.
import {
  ALL_FORMATS,
  AudioSample,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from "./vendor/mediabunny.js";

const FADE_SECONDS = 0.008;

// ranges must be sorted and must not overlap. Resolves to null when canceled.
export async function exportVideo({ file, ranges, beep, signal, onProgress }) {
  const isWebm = /\.webm$/i.test(file.name) || file.type === "video/webm";
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const output = new Output({
    format: isWebm ? new WebMOutputFormat() : new Mp4OutputFormat(),
    target: new BufferTarget(),
  });

  const conversion = await Conversion.init({
    input,
    output,
    audio: { forceTranscode: true, process: (sample) => coverSample(sample, ranges, beep) },
  });

  const lost = conversion.discardedTracks.find(({ track }) => track.type === "video" || track.type === "audio");
  if (!conversion.isValid || lost) {
    throw new Error("This browser can't save this kind of video. Try a current version of Chrome or Edge.");
  }

  const cancel = () => conversion.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  conversion.onProgress = onProgress;

  try {
    if (signal.aborted) {
      return null;
    }

    await conversion.execute();
  } catch (error) {
    if (error instanceof ConversionCanceledError) {
      return null;
    }

    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }

  const extension = isWebm ? "webm" : "mp4";
  return {
    blob: new Blob([output.target.buffer], { type: `video/${extension}` }),
    name: `${file.name.replace(/\.[^.]+$/, "")}-clean.${extension}`,
  };
}

// Seconds between the start of the video and the start of its sound.
export async function getSoundStart(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  return track ? Math.max(0, await track.getFirstTimestamp()) : 0;
}

function coverSample(sample, ranges, beep) {
  const { numberOfChannels, numberOfFrames, sampleRate, timestamp } = sample;
  const end = timestamp + numberOfFrames / sampleRate;
  const active = ranges.filter((range) => range.start < end && range.end > timestamp);
  if (!active.length) {
    return sample;
  }

  const data = new Float32Array(numberOfFrames * numberOfChannels);
  sample.copyTo(data, { planeIndex: 0, format: "f32" });

  for (const range of active) {
    const first = Math.max(0, Math.ceil((range.start - timestamp) * sampleRate));
    const last = Math.min(numberOfFrames, Math.floor((range.end - timestamp) * sampleRate));
    for (let frame = first; frame < last; frame += 1) {
      const time = timestamp + frame / sampleRate;
      // A very short fade at both ends avoids clicks.
      const cover = Math.min(1, (time - range.start) / FADE_SECONDS, (range.end - time) / FADE_SECONDS);
      const tone = beep ? Math.sin(2 * Math.PI * beep.frequency * time) * beep.level * cover : 0;
      for (let channel = 0; channel < numberOfChannels; channel += 1) {
        const index = frame * numberOfChannels + channel;
        data[index] = data[index] * (1 - cover) + tone;
      }
    }
  }

  return new AudioSample({ data, format: "f32", numberOfChannels, sampleRate, timestamp });
}
