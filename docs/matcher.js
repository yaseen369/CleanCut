// The words covered by default. People can change the list on the page.
const DEFAULT_CURSE_WORDS = [
  "fuck, fucks, fucked, fucking, fuckin, fuckin', fucker, fuckers, fck, f*ck, f**k, f-ing, fuck off",
  "fuck-off, fuck it, fuck this, fuck that, shit, shits, shitty, shitting, sh*t, bullshit, bull shit",
  "bull-shit, bullshitting, damn, damned, dammit, damn it, damnit, goddamn, god damn, god-damn",
  "goddamned, god damned, goddammit, god dammit, goddamnit, god damnit, bitch, bitches, bitching",
  "b!tch, ass, asses, asshole, ass hole, assholes, ass holes, a$$hole, dumbass, dumb ass, bastard",
  "bastards, crap, dick, dicks, dickhead, dick head, piss, pissed, pissing, prick, pricks, slut",
  "sluts, whore, whores, cunt, cunts, motherfucker, mother fucker, motherfucking, mother fucking, mf",
  "cock, cocks, pussy, pussies, twat, twats, arse, arsehole, arse hole, wanker, bollocks, hell",
  "motherfuckers, clusterfuck, shithead, shithole, dipshit, horseshit, jackass, smartass, badass, asshat",
  "douche, douchebag, wank, tits, faggot, faggots, nigger, niggers, nigga, niggas, retard, retarded",
].join(", ");

// Curse words that make any longer word a curse word too, like "clusterfuck".
const STEMS = ["fuck", "shit", "bitch"];

// Finds curse words in a list of timestamped words. Used by app.js and by the tests.

function findCurseHits(words, curseWords) {
  const patterns = buildCursePatterns(curseWords);
  if (!patterns.length) {
    return [];
  }

  const normalizedWords = words.map((item, index) => ({
    ...item,
    index,
    normalized: normalizeWord(item.word),
  }));
  const hits = [];

  const stems = STEMS.filter((stem) => patterns.some((pattern) => pattern.normalized === stem));

  for (let index = 0; index < normalizedWords.length; index += 1) {
    const starred = matchStarredWord(normalizedWords, index) || matchStem(normalizedWords[index], stems);
    if (starred) {
      hits.push(starred);
    }

    for (const pattern of patterns) {
      const match = matchPatternAt(normalizedWords, index, pattern);
      if (!match) {
        continue;
      }

      hits.push({
        word: match.text.replace(/^[\s"“]+|[\s.,;:!?"”]+$/g, ""),
        normalized: pattern.normalized,
        start: roundSeconds(match.first.start),
        end: roundSeconds(match.last.end),
        tokenCount: match.tokenCount,
      });
    }
  }

  return dedupeCurseHits(hits);
}

function matchStem(word, stems) {
  if (!stems.some((stem) => word.normalized.includes(stem))) {
    return null;
  }

  return {
    word: word.word.replace(/^[\s"“]+|[\s.,;:!?"”]+$/g, ""),
    normalized: word.normalized,
    start: roundSeconds(word.start),
    end: roundSeconds(word.end),
    tokenCount: 1,
  };
}

// Speech recognition sometimes hides a curse word itself, as "f***" or as "f" followed by "***".
function matchStarredWord(words, index) {
  const current = words[index];
  if (!current.word.includes("**")) {
    return null;
  }

  const previous = words[index - 1];
  const isSplit = /^\*/.test(current.word) && /^[a-z]$/i.test(previous?.word || "");
  return {
    word: isSplit ? `${previous.word}${current.word}` : current.word,
    normalized: current.normalized,
    start: roundSeconds(isSplit ? previous.start : current.start),
    end: roundSeconds(current.end),
    tokenCount: 1,
  };
}

function parseCurseWords(value) {
  return String(value || "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
}

function buildCursePatterns(curseWords) {
  return curseWords
    .map((phrase) => {
      const tokens = String(phrase)
        .split(/\s+/)
        .map(normalizeWord)
        .filter(Boolean);

      if (!tokens.length) {
        return null;
      }

      return {
        label: phrase.trim(),
        compact: tokens.join(""),
        normalized: tokens.join(" "),
        tokens,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.tokens.length - a.tokens.length || b.normalized.length - a.normalized.length);
}

function matchPatternAt(normalizedWords, index, pattern) {
  const currentWord = normalizedWords[index];
  if (!currentWord?.normalized) {
    return null;
  }

  if (pattern.tokens.length > 1 && currentWord.normalized === pattern.compact) {
    return {
      first: currentWord,
      last: currentWord,
      text: currentWord.word,
      tokenCount: pattern.tokens.length,
    };
  }

  const phraseWords = normalizedWords.slice(index, index + pattern.tokens.length);
  if (phraseWords.length !== pattern.tokens.length) {
    return null;
  }

  const matches = phraseWords.every((word, wordIndex) => word.normalized === pattern.tokens[wordIndex]);
  if (!matches) {
    return null;
  }

  return {
    first: phraseWords[0],
    last: phraseWords[phraseWords.length - 1],
    text: phraseWords.map((word) => word.word).join(" "),
    tokenCount: pattern.tokens.length,
  };
}

function dedupeCurseHits(hits) {
  const bestByTime = new Map();

  hits.forEach((hit) => {
    const key = `${hit.start}-${hit.end}`;
    const previous = bestByTime.get(key);
    if (!previous || hit.tokenCount > previous.tokenCount || hit.word.length > previous.word.length) {
      bestByTime.set(key, hit);
    }
  });

  return [...bestByTime.values()]
    .sort((a, b) => a.start - b.start || b.tokenCount - a.tokenCount)
    .filter((hit, index, sorted) => {
      const previous = sorted[index - 1];
      if (!previous) {
        return true;
      }

      const sameStart = Math.abs(previous.start - hit.start) < 0.001;
      const containedByPrevious = hit.end <= previous.end + 0.001;
      return !(sameStart && containedByPrevious && previous.tokenCount >= hit.tokenCount);
    })
    .map(({ tokenCount, ...hit }) => hit);
}

function normalizeWord(value) {
  const compact = String(value || "")
    .toLowerCase()
    .replace(/@/g, "a")
    .replace(/[!|1]/g, "i")
    .replace(/[$5]/g, "s")
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/\+/g, "t")
    .replace(/[^a-z0-9']/g, "")
    .replace(/^'+|'+$/g, "")
    .replace(/'/g, "");

  const obfuscatedWords = new Map([
    ["fk", "fuck"],
    ["fck", "fuck"],
    ["fuk", "fuck"],
    ["fuq", "fuck"],
    ["fkn", "fuckin"],
    ["fckin", "fuckin"],
    ["fcking", "fucking"],
    ["sht", "shit"],
    ["shyt", "shit"],
    ["btch", "bitch"],
    ["bch", "bitch"],
    ["azz", "ass"],
    ["azzhole", "asshole"],
    ["ahole", "asshole"],
    ["cnt", "cunt"],
    ["dmn", "damn"],
    ["gddamn", "goddamn"],
    ["gdamn", "goddamn"],
  ]);

  return obfuscatedWords.get(compact) || compact;
}

function roundSeconds(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

if (typeof module !== "undefined") {
  module.exports = { DEFAULT_CURSE_WORDS, findCurseHits, normalizeWord, parseCurseWords };
}
