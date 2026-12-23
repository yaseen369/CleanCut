// Decides which finds count, after listening several times at different speeds.
//
// Every find has a score: 0 fits the sound perfectly, and the further below 0, the less likely it is.
// The limits were chosen on three hours of real recordings, with and without swearing.

// Good enough on its own: in the first pass, and in the passes that double-check it.
const SURE_FIRST = -5;
const SURE_AGAIN = -4;
// Too uncertain to cover, but likely enough to ask about: the best score, and the average of all passes.
const MAYBE_BEST = -7;
const MAYBE_AVERAGE = -8;
// Counts for a pass that didn't notice the word at all.
const NOT_FOUND = -14;
// The passes can disagree a little about when a word was said.
const SLACK_SECONDS = 0.16;

// `passes` holds a list of finds for each pass: { word, start, end, score }.
// Returns { hits, maybes }. There are no maybes until all passes are complete.
export function judge(passes, isComplete) {
  const finds = passes.flatMap((list, pass) => list.map((find) => ({ ...find, pass })));
  const hits = keepBest(finds.filter(({ score, pass }) => score >= (pass ? SURE_AGAIN : SURE_FIRST)));
  if (!isComplete) {
    return { hits, maybes: [] };
  }

  const maybes = finds
    .filter((find) => find.score >= MAYBE_BEST && !hits.some((hit) => overlaps(hit, find)))
    .filter((find) => {
      const scores = passes.map((list) =>
        list
          .filter((other) => overlaps(other, find, SLACK_SECONDS) && isRelated(other.word, find.word))
          .reduce((best, { score }) => Math.max(best, score), NOT_FOUND),
      );
      return scores.reduce((sum, score) => sum + score, 0) / scores.length >= MAYBE_AVERAGE;
    });
  return { hits, maybes: keepBest(maybes) };
}

function overlaps(a, b, slack = 0) {
  return a.start < b.end + slack && a.end > b.start - slack;
}

// "fuck" and "fucking", or "damn" and "god damn".
function isRelated(a, b) {
  return a.includes(b) || b.includes(a) || a.slice(0, 4) === b.slice(0, 4);
}

// Where finds overlap, keeps one: the earliest pass first, so a word that is already on screen doesn't
// change later on. Within a pass, the likeliest wins, and the longest word among equals.
function keepBest(finds) {
  const kept = [];
  [...finds]
    .sort((a, b) => a.pass - b.pass || b.score - a.score || b.word.length - a.word.length)
    .forEach((find) => {
      if (!kept.some((other) => overlaps(other, find))) {
        kept.push(find);
      }
    });
  return kept.sort((a, b) => a.start - b.start).map(({ word, start, end }) => ({ word, start, end }));
}
