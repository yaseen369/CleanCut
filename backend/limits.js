// Usage limits that protect the server and the Hugging Face quota when the app is public.
// Counters live in memory, so they reset whenever the server restarts.

const HOUR_MS = 60 * 60 * 1000;

function createLimits({ maxConcurrent, requestsPerHour, dailyAudioSeconds, now = Date.now }) {
  let active = 0;
  let day = "";
  let usedSeconds = 0;
  const visits = new Map();

  function refuse(status, error) {
    return { ok: false, status, error };
  }

  function rollDay() {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      usedSeconds = 0;
    }
  }

  // Call before accepting an upload. Every ok result must be paired with one leave().
  function enter(visitor) {
    rollDay();
    if (usedSeconds >= dailyAudioSeconds) {
      return refuse(429, "The daily transcription limit has been reached. Please try again tomorrow.");
    }

    if (active >= maxConcurrent) {
      return refuse(503, "The server is busy with another video. Please try again in a minute.");
    }

    const cutoff = now() - HOUR_MS;
    for (const [key, times] of visits) {
      if (times[times.length - 1] <= cutoff) {
        visits.delete(key);
      }
    }

    const recent = (visits.get(visitor) || []).filter((time) => time > cutoff);
    if (recent.length >= requestsPerHour) {
      return refuse(429, "You have reached the hourly limit. Please try again later.");
    }

    if (Number.isFinite(requestsPerHour)) {
      visits.set(visitor, [...recent, now()]);
    }
    active += 1;
    return { ok: true };
  }

  function leave() {
    active = Math.max(0, active - 1);
  }

  // Call once the audio length is known, before any audio is sent to Hugging Face.
  function reserveAudio(seconds) {
    rollDay();
    if (usedSeconds + seconds > dailyAudioSeconds) {
      return refuse(429, "This video would pass today's transcription limit. Try a shorter one or come back tomorrow.");
    }

    usedSeconds += seconds;
    return { ok: true };
  }

  return { enter, leave, reserveAudio };
}

module.exports = { createLimits };
