// Plays sound faster (above 1) or slower (below 1). The pitch changes along with it, like on a tape.
export function changeSpeed(audio, speed) {
  if (speed === 1) {
    return audio;
  }

  const last = audio.length - 1;
  const result = new Float32Array(Math.floor(audio.length / speed));
  for (let index = 0; index < result.length; index += 1) {
    const position = index * speed;
    const at = Math.floor(position);
    const part = position - at;
    // A smooth curve through the four samples around this position (Catmull-Rom).
    const a = audio[Math.max(0, at - 1)];
    const b = audio[at];
    const c = audio[Math.min(last, at + 1)];
    const d = audio[Math.min(last, at + 2)];
    result[index] =
      b + 0.5 * part * (c - a + part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)));
  }
  return result;
}
