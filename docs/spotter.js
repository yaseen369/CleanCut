// Finds words directly in the output of the speech model, frame by frame.
//
// The model gives, for every moment, how likely each piece of a word is. A transcript keeps only the
// likeliest pieces, so a swear word the model half heard ends up misspelled or missing. This compares
// how well a wanted word fits the sound with how well the model's own best guess fits it. A score of 0
// means the word is the best guess, and the further below 0, the less likely it is.

const SPACE = "▁";
// Endings that still count as the same word, so "fuck" also finds "fucks" and "fucking".
// "e" and "se" are for "ass" and "arse", which the model sometimes mixes into "assse".
const ENDINGS = new Set(["s", "es", "ed", "in", "ing", "ings", "'s", "e", "se"]);

// Finds below this are noise. What to do with the others is up to judge.js.
const THRESHOLD = -12;
// Very short words that start with a vowel, like "ass", hide inside many ordinary words.
const SHORT_THRESHOLD = -0.5;

// The model sometimes writes a word the way it sounds. Such a spelling also fits other words, like
// the name "Hoare", so it has to fit the sound better.
const SPELLING_PENALTY = 2;
const SOUND_SPELLINGS = { whore: ["hore", "hoor", "haore"] };

export class Spotter {
  constructor(tokens) {
    this.originals = tokens;
    this.tokens = tokens.map((token) => token.toLowerCase());
    this.blank = tokens.length - 1;
    this.byText = new Map();
    this.tokens.forEach((token, id) => {
      if (id !== this.blank && !token.startsWith("<")) {
        this.byText.set(token, [...(this.byText.get(token) || []), id]);
      }
    });
    this.longest = Math.max(...this.tokens.map((token) => token.length));
  }

  // Lists every way to spell the phrase with the model's word pieces.
  compile(phrase) {
    const text = SPACE + phrase.toLowerCase().trim().replace(/\s+/g, SPACE);
    const arcs = [];
    for (let from = 0; from < text.length; from += 1) {
      for (let to = from + 1; to <= Math.min(text.length, from + this.longest); to += 1) {
        const ids = this.byText.get(text.slice(from, to));
        if (ids) {
          arcs.push({ from, to, ids });
        }
      }
    }
    return { phrase, length: text.length, arcs };
  }

  // The same for a phrase and the other ways the model may write it.
  compileAll(phrase) {
    return [phrase, ...(SOUND_SPELLINGS[phrase.toLowerCase()] || [])]
      .map((spelling, index) => ({ ...this.compile(spelling), phrase, penalty: index ? SPELLING_PENALTY : 0 }))
      .filter(({ arcs }) => arcs.length);
  }

  // logits holds `frames` rows of one log probability per token.
  prepare(logits, frames) {
    const size = this.tokens.length;
    const best = new Uint16Array(frames);
    // Tenths of a point below the best guess. One byte each keeps an hour of video under 50 MB.
    const distance = new Uint8Array(frames * size);
    for (let frame = 0; frame < frames; frame += 1) {
      const row = frame * size;
      let top = 0;
      for (let id = 1; id < size; id += 1) {
        if (logits[row + id] > logits[row + top]) {
          top = id;
        }
      }
      best[frame] = top;
      for (let id = 0; id < size; id += 1) {
        distance[row + id] = Math.min(255, Math.round((logits[row + top] - logits[row + id]) * 10));
      }
    }
    return { best, distance, frames };
  }

  // Returns the places where the phrase scores at least `threshold`: { first, last, score } in frames.
  find({ best, distance, frames }, { length, arcs }, threshold) {
    const size = this.tokens.length;
    const none = { score: -Infinity, first: 0 };
    let arcStates = arcs.map(() => none);
    let gapStates = Array.from({ length: length + 1 }, () => none);
    const found = [];

    for (let frame = 0; frame < frames; frame += 1) {
      const row = frame * size;
      // The best way to have reached each position in the text by the previous frame.
      const reached = gapStates.slice();
      reached[0] = { score: 0, first: frame };
      arcs.forEach((arc, index) => {
        if (arcStates[index].score > reached[arc.to].score) {
          reached[arc.to] = arcStates[index];
        }
      });

      arcStates = arcs.map((arc, index) => {
        const from = arcStates[index].score > reached[arc.from].score ? arcStates[index] : reached[arc.from];
        if (from.score < threshold) {
          return none;
        }
        let nearest = Infinity;
        for (const id of arc.ids) {
          nearest = Math.min(nearest, distance[row + id]);
        }
        const score = from.score - nearest / 10;
        return score < threshold ? none : { score, first: from.first };
      });

      const gap = -distance[row + this.blank] / 10;
      gapStates = reached.map(({ score, first }, position) =>
        position > 0 && position < length && score + gap >= threshold ? { score: score + gap, first } : none,
      );

      arcs.forEach((arc, index) => {
        const state = arcStates[index];
        if (arc.to === length && state.score >= threshold && this.endsWord(best, frame)) {
          found.push({ first: state.first, last: frame, score: state.score });
        }
      });
    }

    return keepBest(found);
  }

  // Finds all compiled phrases: { word, first, last, score }.
  findAll(heard, phrases) {
    return keepBest(
      phrases.flatMap((phrase) => {
        const threshold = /^[aeiou]\S{0,4}$/i.test(phrase.phrase) ? SHORT_THRESHOLD : THRESHOLD;
        return this.find(heard, phrase, threshold).map((hit) => ({
          ...hit,
          word: phrase.phrase,
          score: hit.score - (phrase.penalty || 0),
        }));
      }),
    );
  }

  // Tells "ass" from "assist": looks at what the model heard right after this frame.
  endsWord(best, frame) {
    let ending = "";
    let previous = best[frame];
    for (let next = frame + 1; next < best.length; next += 1) {
      const id = best[next];
      if (id !== previous && id !== this.blank) {
        const token = this.tokens[id];
        if (!/^[a-z']/.test(token)) {
          break;
        }
        ending += token;
      }
      previous = id;
    }
    return !ending || ENDINGS.has(ending);
  }

  // The model's own transcript as words: { word, first, last } in frames.
  readWords({ best }) {
    const words = [];
    let previous = this.blank;
    best.forEach((id, frame) => {
      if (id !== this.blank && id !== previous) {
        const token = this.originals[id];
        if (token.startsWith(SPACE) || !words.length) {
          words.push({ word: "", first: frame, last: frame });
        }
        const word = words[words.length - 1];
        word.word += token.replace(SPACE, "");
        word.last = frame;
      }
      previous = id;
    });
    return words.filter(({ word }) => word);
  }
}

// Where finds overlap, keeps the likeliest, and the longest word among equals.
function keepBest(found) {
  const kept = [];
  found
    .sort((a, b) => b.score - a.score || (b.word || "").length - (a.word || "").length || a.last - b.last)
    .forEach((item) => {
      if (!kept.some((other) => item.first <= other.last && item.last >= other.first)) {
        kept.push(item);
      }
    });
  return kept.sort((a, b) => a.first - b.first);
}
