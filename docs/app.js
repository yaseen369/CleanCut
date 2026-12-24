const BEEP = { frequency: 980, level: 0.15 };
// Word times are not exact, so each censored word covers a little extra on both sides.
// Measured by muting words in real recordings until they could no longer be recognized.
const PADDING_BEFORE = 0.24;
const PADDING_AFTER = 0.16;
const NUDGE = 0.05;
const MARK_LENGTH = 0.8;
const PARAGRAPH_PAUSE = 1.2;
const PARAGRAPH_WORDS = 60;

const $ = (id) => document.getElementById(id);
const video = $("video");

const state = {
  file: null,
  fileUrl: "",
  // Everything that can be censored: transcript words, and moments marked by hand (isMark).
  // Each has: id, word, start, end, isAuto, choice (true, false or null for "follow the word list").
  // An item that may be a swear word also has: maybe, the find from `maybes` that it belongs to.
  items: [],
  // What the speech model reported: the words it wrote down, the listed words it found in the sound,
  // and the listed words it only suspects.
  words: [],
  hits: [],
  maybes: [],
  ranges: [],
  selectedId: null,
  nextId: 1,
  // Seconds of picture before the sound begins. Usually 0.
  soundStart: 0,
  // What is heard while playing: "mute", "beep" or "original". Saving uses the last of the first two.
  cover: "beep",
  saveCover: "beep",
  curseWords: readSetting("curseWords") || DEFAULT_CURSE_WORDS,
  listener: null,
  job: 0,
  isListening: false,
  // After listening, the video is checked again in the background. It can be edited meanwhile.
  isChecking: false,
  // How many words were found by the time the video was saved, if that was before the check ended.
  savedCount: null,
  save: null,
  stopAt: null,
  audio: null,
  scrolledAt: 0,
};

// ---------- Opening a video ----------

function openFile(file) {
  if (!file) {
    return;
  }

  if (state.save) {
    showOpenError(`${state.file.name} is still being saved. Try again in a moment.`);
    return;
  }

  if (!file.type.startsWith("video/") && !/\.(mp4|m4v|mov|webm|mkv)$/i.test(file.name)) {
    showOpenError("That file isn't a video. Try an MP4, MOV or WebM file.");
    return;
  }

  stopListening();
  URL.revokeObjectURL(state.fileUrl);
  state.file = file;
  state.fileUrl = URL.createObjectURL(file);
  state.items = [];
  state.words = [];
  state.hits = [];
  state.maybes = [];
  state.savedCount = null;
  state.selectedId = null;
  state.stopAt = null;

  $("startError").textContent = "";
  $("fileName").textContent = file.name;
  showEditor();
  video.src = state.fileUrl;
  renderWords();
  listen(file);
}

// The browser's Back button leads from the editor to the start page, and Forward leads back.
function showEditor() {
  document.body.dataset.view = "editor";
  if (history.state !== "editor") {
    history.pushState("editor", "");
  }
}

// The video stays open and keeps being worked on, so a wrong click doesn't lose anything.
function showStart() {
  video.pause();
  document.body.dataset.view = "start";
  $("startError").textContent = "";
  $("returnButton").hidden = !state.file;
  $("returnButton").textContent = state.file ? `Back to ${state.file.name}` : "";
}

function showOpenError(message) {
  if (document.body.dataset.view === "start") {
    $("startError").textContent = message;
  } else {
    showToast(message);
  }
}

// ---------- Finding the words ----------

async function listen(file) {
  const job = state.job;
  state.isListening = true;
  showProgress("Reading the sound");
  refresh();

  try {
    const [audio, soundStart] = await Promise.all([readAudio(file), readSoundStart(file)]);
    if (job !== state.job) {
      return;
    }

    state.soundStart = soundStart;
    await runListener(audio, job);
    if (job === state.job) {
      finishListening();
    }
  } catch (error) {
    if (job === state.job) {
      console.error(error);
      finishListening(error.message);
    }
  }
}

function finishListening(message = state.words.length ? "" : "No speech was found in this video.") {
  state.isListening = false;
  if (state.isChecking) {
    refresh();
    return;
  }
  $("progress").hidden = !message;
  $("progressBar").hidden = true;
  $("progressText").textContent = message;
  refresh();
}

function finishChecking() {
  state.isChecking = false;
  finishListening();
  const missed = state.savedCount === null ? 0 : countFound() - state.savedCount;
  if (missed > 0) {
    showToast(`${missed} more ${missed === 1 ? "word was" : "words were"} found after you saved. Save the video again.`);
  }
}

function stopListening() {
  state.job += 1;
  if (state.isListening || state.isChecking) {
    state.isListening = false;
    state.isChecking = false;
    state.listener?.then((listener) => listener.stop());
  }
}

// Without a fraction the bar shows that work is going on, but not how much is left.
function showProgress(message, fraction) {
  $("progress").hidden = false;
  $("progressBar").hidden = false;
  $("progressText").textContent = message;
  if (fraction === undefined) {
    $("progressBar").removeAttribute("value");
  } else {
    $("progressBar").value = fraction;
  }
}

// Decodes the video's sound to the mono 16 kHz samples that the speech model expects.
async function readAudio(file) {
  const context = new OfflineAudioContext(1, 1, 16000);
  let decoded;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("No sound could be read from this video. Try an MP4 or WebM file with sound.");
  }

  const mono = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel += 1) {
    const samples = decoded.getChannelData(channel);
    for (let index = 0; index < mono.length; index += 1) {
      mono[index] += samples[index] / decoded.numberOfChannels;
    }
  }

  return mono;
}

async function readSoundStart(file) {
  try {
    const { getSoundStart } = await import("./exporter.js");
    return await getSoundStart(file);
  } catch (error) {
    console.warn("The start of the sound couldn't be read.", error);
    return 0;
  }
}

// The listener loads on first use, together with the speech model.
function getListener() {
  state.listener ||= import("./listener.js").then(({ Listener }) => new Listener());
  return state.listener;
}

// Starts the download while the person is still picking a file. Errors show up when a video is opened.
function warmUp() {
  getListener()
    .then((listener) => listener.prepare())
    .catch(() => {});
}

async function runListener(audio, job) {
  const listener = await getListener();
  if (job !== state.job) {
    return;
  }

  const whileCurrent =
    (action) =>
    (...values) => {
      if (job === state.job) {
        action(...values);
      }
    };
  await listener.listen(audio, getSpokenPhrases(), {
    onLoading: whileCurrent((fraction) =>
      showProgress(`Getting speech recognition ready, ${percent(fraction)}`, fraction),
    ),
    onProgress: whileCurrent((fraction) => showProgress(`Listening for swear words, ${percent(fraction)}`, fraction)),
    onChecking: whileCurrent((fraction) => {
      state.isChecking = true;
      showProgress(`Double-checking, ${percent(fraction)}. You can already edit.`, fraction);
    }),
    onChecked: whileCurrent(finishChecking),
    onHeard: whileCurrent(({ words, hits, maybes }) => {
      state.words = words.map(toVideoTime);
      state.hits = hits.map(toVideoTime);
      state.maybes = maybes.map(toVideoTime);
      updateItems();
    }),
  });
}

function toVideoTime({ word, start, end }) {
  return { word, start: start + state.soundStart, end: end + state.soundStart };
}

// Combines what was heard, the word list and the marks made by hand into one list for the transcript.
// Earlier choices are kept, because this runs again for every new part and every change of the word list.
function updateItems() {
  const earlier = new Map(state.items.map((item) => [getKey(item), item]));
  let items = state.words.map((word) => ({ ...word, isAuto: false }));

  findCurseHits(items, parseCurseWords(state.curseWords)).forEach((hit) => {
    items.forEach((item) => {
      const middle = (item.start + item.end) / 2;
      item.isAuto ||= middle >= hit.start - 0.001 && middle <= hit.end + 0.001;
    });
  });

  // Leaves out words that were just removed from the list, until the new search is done.
  const phrases = new Set(getSpokenPhrases());
  state.hits.filter((hit) => phrases.has(hit.word)).forEach((hit) => {
    const covered = getCovered(items, hit);
    const heard = covered.map((item) => normalizeWord(item.word)).join("");
    const wanted = hit.word.split(" ").map(normalizeWord).join("");
    if (covered.some((item) => item.isAuto) || (covered.length && heard.includes(wanted))) {
      covered.forEach((item) => {
        item.isAuto = true;
      });
      return;
    }

    // The transcript has something else here, like "kunt". Show the word that was found in the sound.
    const ending = covered[covered.length - 1]?.word.match(/[.,!?;:]+$/)?.[0] || "";
    items = items.filter((item) => !covered.includes(item));
    items.push({ word: hit.word + ending, start: hit.start, end: hit.end, isAuto: true, replaced: covered });
  });

  // Only a question, so the transcript keeps its own words where it has any.
  state.maybes.filter((maybe) => phrases.has(maybe.word)).forEach((maybe) => {
    const covered = getCovered(items, maybe);
    if (covered.some((item) => item.isAuto || item.maybe)) {
      return;
    }
    covered.forEach((item) => {
      item.maybe = maybe;
    });
    if (!covered.length) {
      items.push({ ...maybe, word: `${maybe.word}?`, isAuto: false, maybe });
    }
  });

  state.items = [...items, ...state.items.filter((item) => item.isMark)]
    .sort((a, b) => a.start - b.start)
    .map((item) => {
      if (item.isMark) {
        return item;
      }
      const { replaced = [], ...rest } = item;
      const { id, choice, startShift, endShift } = [item, ...replaced]
        .map((old) => earlier.get(getKey(old)))
        .find(Boolean) || { id: state.nextId++, choice: null };
      return { ...rest, id, choice, startShift, endShift, isMark: false };
    });
  renderWords();
}

// The items that were said at the same time as something found in the sound.
// The two sources can be a moment apart, so touching a neighbouring word isn't enough.
function getCovered(items, found) {
  return items.filter((item) => {
    const shared = Math.min(item.end, found.end) - Math.max(item.start, found.start);
    return shared > 0 && shared >= Math.min(item.end - item.start, found.end - found.start) / 2 - 0.001;
  });
}

function getKey(item) {
  return item.isMark ? `mark ${item.id}` : `${item.start.toFixed(2)} ${item.end.toFixed(2)}`;
}

// The words and phrases to look for in the sound itself. Disguised spellings only matter in text.
function getSpokenPhrases() {
  const phrases = parseCurseWords(state.curseWords)
    .map((phrase) => phrase.toLowerCase().replace(/-/g, " "))
    .filter((phrase) => /^[a-z' ]{3,}$/.test(phrase) && /[aeiouy]/.test(phrase));
  return [...new Set(phrases)];
}

// ---------- What gets censored ----------

function isCensored(item) {
  return item.choice ?? item.isAuto;
}

function countFound() {
  return state.items.filter((item) => item.isAuto).length;
}

// Whether it may be a swear word and nobody has decided yet.
function isOpenQuestion(item) {
  return Boolean(item.maybe) && item.choice === null;
}

// The first item of every open question. One question can span several words.
function getOpenQuestions() {
  const open = state.items.filter(isOpenQuestion);
  return open.filter((item, index) => item.maybe !== open[index - 1]?.maybe);
}

// Goes to the next open question after the selected word, or else to the first one, and plays it.
function showNextQuestion() {
  const questions = getOpenQuestions();
  const after = getSelected()?.start ?? -1;
  const next = questions.find((item) => item.start > after) || questions[0];
  select(next, { scroll: true });
  if (next) {
    playItem(next);
  }
}

function playItem(item) {
  const { start, end } = getRange(item);
  play(Math.max(0, start - 1), end + 0.8);
}

function getRange(item) {
  const limit = video.duration || Infinity;
  const start = Math.max(0, item.start - (item.isMark ? 0 : PADDING_BEFORE) + (item.startShift || 0));
  const end = Math.min(limit, item.end + (item.isMark ? 0 : PADDING_AFTER) + (item.endShift || 0));
  return { start, end: Math.max(start + NUDGE, end) };
}

function mergeRanges(ranges) {
  const merged = [];
  [...ranges]
    .sort((a, b) => a.start - b.start)
    .forEach((range) => {
      const last = merged[merged.length - 1];
      if (last && range.start <= last.end) {
        last.end = Math.max(last.end, range.end);
      } else {
        merged.push({ ...range });
      }
    });
  return merged;
}

function setCensored(items, value) {
  items.forEach((item) => {
    item.choice = value;
  });
  refresh();
}

function addMark() {
  const length = Math.min(MARK_LENGTH, video.duration || MARK_LENGTH);
  const start = Math.min(Math.max(0, video.currentTime - length / 2), Math.max(0, video.duration - length));
  const mark = {
    id: state.nextId++,
    word: "marked by hand",
    start,
    end: start + length,
    isMark: true,
    isAuto: false,
    choice: true,
  };

  video.pause();
  state.items.push(mark);
  state.items.sort((a, b) => a.start - b.start);
  renderWords();
  select(mark, { scroll: true });
}

function select(item, { scroll = false } = {}) {
  state.selectedId = item?.id ?? null;
  refresh();
  if (item && scroll) {
    getElement(item).scrollIntoView({ block: "nearest" });
  }
}

function getSelected() {
  return state.items.find((item) => item.id === state.selectedId);
}

// ---------- Drawing ----------

// Redraws the transcript. Needed only when words are added or removed.
function renderWords() {
  const paragraphs = [];
  let count = 0;
  let previous = null;

  state.items.forEach((item) => {
    const endsSentence = /[.!?]["”]?$/.test(previous?.word || "");
    const isPause = previous && item.start - previous.end > PARAGRAPH_PAUSE;
    if (!previous || isPause || (count >= PARAGRAPH_WORDS && endsSentence)) {
      const paragraph = document.createElement("p");
      const time = document.createElement("button");
      time.type = "button";
      time.className = "stamp";
      time.dataset.time = item.start;
      time.textContent = formatTime(item.start);
      time.setAttribute("aria-label", `Go to ${formatTime(item.start)}`);
      paragraph.append(time);
      paragraphs.push(paragraph);
      count = 0;
    }

    const word = document.createElement("button");
    word.type = "button";
    word.className = "word";
    word.dataset.id = item.id;
    paragraphs[paragraphs.length - 1].append(word, " ");
    count += 1;
    previous = item;
  });

  // Redrawing would drop the keyboard focus, so it goes back to the same word.
  const focusedId = $("words").contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
  $("words").replaceChildren(...paragraphs);
  refresh();
  if (focusedId) {
    $("words").querySelector(`[data-id="${focusedId}"]`)?.focus({ preventScroll: true });
  }
}

// Brings everything on screen in line with the state.
function refresh() {
  const censored = state.items.filter(isCensored);
  state.ranges = mergeRanges(censored.map(getRange));

  const elements = $("words").querySelectorAll(".word");
  const focusStop = getSelected() || censored[0] || state.items[0];
  state.items.forEach((item, index) => {
    const element = elements[index];
    if (!element) {
      return;
    }

    const covered = isCensored(item);
    const text = item.isMark ? "marked" : covered ? maskWord(item.word) : item.word;
    if (element.textContent !== text) {
      element.textContent = text;
    }
    element.classList.toggle("censored", covered);
    element.classList.toggle("selected", item.id === state.selectedId);
    element.classList.toggle("maybe", isOpenQuestion(item));
    element.setAttribute(
      "aria-label",
      covered ? `${bareWord(item)}, censored` : isOpenQuestion(item) ? `${bareWord(item)}, to check` : item.word,
    );
    // One tab stop for the whole transcript; arrow keys move between words.
    element.tabIndex = item === focusStop ? 0 : -1;
  });

  renderMarks(censored);
  renderInspector();

  const count = censored.length;
  const total = `${count} ${count === 1 ? "word" : "words"} censored`;
  $("summary").textContent = state.isListening ? (count ? `${total} so far` : "Finding swear words") : count ? total : "Nothing to censor";
  const questions = getOpenQuestions().length;
  $("checkButton").hidden = !questions || state.isListening;
  $("checkButton").textContent = `${questions} to check`;
  $("saveButton").disabled = state.isListening || !count || Boolean(state.save);
  $("wordListButton").disabled = Boolean(state.save);
  updateSound();
}

function renderMarks(censored) {
  const duration = video.duration;
  if (!duration) {
    $("marks").replaceChildren();
    return;
  }

  $("marks").replaceChildren(
    ...censored.map((item) => {
      const { start, end } = getRange(item);
      const mark = document.createElement("button");
      mark.type = "button";
      mark.tabIndex = -1;
      mark.dataset.id = item.id;
      mark.className = item.id === state.selectedId ? "mark selected" : "mark";
      mark.style.left = `${(start / duration) * 100}%`;
      mark.style.width = `${((end - start) / duration) * 100}%`;
      mark.setAttribute("aria-label", `${bareWord(item)} at ${formatTime(start)}`);
      return mark;
    }),
  );
}

function renderInspector() {
  const panel = $("inspector");
  const item = getSelected();
  const focusedAction = panel.contains(document.activeElement) ? document.activeElement.dataset.action : "";

  if (!item) {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = state.items.length
      ? "Click a word to censor it. Click a censored word to change it."
      : "Words appear here as they are heard.";
    panel.replaceChildren(hint);
    return;
  }

  const covered = isCensored(item);
  const isQuestion = isOpenQuestion(item);
  const title = document.createElement("p");
  title.className = "inspector-title";
  title.textContent = item.isMark
    ? "Marked by hand"
    : isQuestion
      ? `Is this “${item.maybe.word}”?`
      : `“${bareWord(item)}”`;

  const actions = document.createElement("div");
  actions.className = "inspector-actions";
  actions.append(createAction("listen", "Listen"));
  if (item.isMark) {
    actions.append(createAction("remove", "Remove"));
  } else if (isQuestion) {
    actions.append(createAction("yes", "Yes, censor"), createAction("no", "No"));
  } else {
    actions.append(createAction("toggle", covered ? "Don't censor" : "Censor"));
    const others = getSameWords(item).filter((other) => isCensored(other) !== covered);
    if (others.length) {
      const total = getSameWords(item).length;
      actions.append(createAction("all", covered ? `Censor all ${total}` : `Don't censor any of ${total}`));
    }
  }

  const parts = [title, actions];
  if (covered) {
    const { start, end } = getRange(item);
    const times = document.createElement("div");
    times.className = "inspector-times";
    times.append(createTimeControl("Start", "start", start), createTimeControl("End", "end", end));
    parts.push(times);
  }

  panel.replaceChildren(...parts);
  if (focusedAction) {
    (panel.querySelector(`[data-action="${focusedAction}"]`) || panel.querySelector("button"))?.focus();
  }
}

function createAction(action, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button small";
  button.dataset.action = action;
  button.textContent = text;
  return button;
}

function createTimeControl(label, edge, seconds) {
  const group = document.createElement("div");
  group.className = "time-control";
  const text = document.createElement("span");
  text.textContent = `${label} ${formatTime(seconds, 2)}`;
  const earlier = createAction(`${edge}-earlier`, "−");
  earlier.setAttribute("aria-label", `${label} earlier`);
  const later = createAction(`${edge}-later`, "+");
  later.setAttribute("aria-label", `${label} later`);
  group.append(text, earlier, later);
  return group;
}

function handleInspectorAction(action) {
  const item = getSelected();
  if (!item) {
    return;
  }

  if (action === "listen") {
    playItem(item);
  } else if (action === "yes" || action === "no") {
    setCensored(state.items.filter((other) => other.maybe === item.maybe), action === "yes");
    if (getOpenQuestions().length) {
      showNextQuestion();
    }
  } else if (action === "toggle") {
    setCensored([item], !isCensored(item));
  } else if (action === "all") {
    setCensored(getSameWords(item), isCensored(item));
  } else if (action === "remove") {
    state.items = state.items.filter((other) => other !== item);
    state.selectedId = null;
    renderWords();
  } else {
    const [edge, direction] = action.split("-");
    nudge(item, edge, direction === "later" ? NUDGE : -NUDGE);
  }
}

function nudge(item, edge, amount) {
  const { start, end } = getRange(item);
  const isTooShort = edge === "start" ? end - (start + amount) < NUDGE : end + amount - start < NUDGE;
  const isOutside = edge === "start" ? start + amount < -0.001 : end + amount > video.duration + 0.001;
  if (isTooShort || isOutside) {
    return;
  }

  const key = `${edge}Shift`;
  item[key] = (item[key] || 0) + amount;
  refresh();
}

function getSameWords(item) {
  const word = normalizeWord(item.word);
  return word ? state.items.filter((other) => !other.isMark && normalizeWord(other.word) === word) : [item];
}

function getElement(item) {
  return $("words").querySelector(`[data-id="${item.id}"]`);
}

function bareWord(item) {
  return item.word.replace(/^[\s"“(]+|[\s.,;:!?"”)]+$/g, "") || item.word;
}

// "shit," becomes "s•••,"
function maskWord(word) {
  let isFirst = true;
  return word.replace(/[\p{L}\p{N}*@$]/gu, (letter) => {
    const shown = isFirst ? letter : "•";
    isFirst = false;
    return shown;
  });
}

function showToast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => $("toast").classList.remove("visible"), 6000);
}

// ---------- Playing ----------

function play(from, until = null) {
  setUpSound();
  if (from !== undefined) {
    video.currentTime = from;
  }
  state.stopAt = until;
  video.play().catch(() => {});
}

function togglePlay() {
  if (video.paused) {
    play();
  } else {
    video.pause();
  }
}

function seekTo(time) {
  state.stopAt = null;
  video.currentTime = time;
}

function setUpSound() {
  if (!state.audio) {
    const context = new AudioContext();
    const sound = context.createGain();
    const beep = context.createGain();
    const oscillator = context.createOscillator();

    beep.gain.value = 0;
    oscillator.frequency.value = BEEP.frequency;
    context.createMediaElementSource(video).connect(sound).connect(context.destination);
    oscillator.connect(beep).connect(context.destination);
    oscillator.start();
    state.audio = { context, sound, beep, isCovered: null, cover: "" };
  }

  state.audio.context.resume();
}

function updateSound() {
  const { audio, cover } = state;
  if (!audio) {
    return;
  }

  const time = video.currentTime;
  const isCovered =
    cover !== "original" && !video.paused && state.ranges.some((range) => time >= range.start && time <= range.end);
  if (isCovered === audio.isCovered && cover === audio.cover) {
    return;
  }

  audio.isCovered = isCovered;
  audio.cover = cover;
  const now = audio.context.currentTime;
  audio.sound.gain.setTargetAtTime(isCovered ? 0 : 1, now, 0.005);
  audio.beep.gain.setTargetAtTime(isCovered && cover === "beep" ? BEEP.level : 0, now, 0.005);
}

function followPlayback() {
  updateSound();
  if (!video.paused) {
    if (state.stopAt !== null && video.currentTime >= state.stopAt) {
      state.stopAt = null;
      video.pause();
    }
    updateTime();
  }
  requestAnimationFrame(followPlayback);
}

function updateTime() {
  const time = video.currentTime;
  $("currentTime").textContent = formatTime(time);
  $("seek").value = time;
  $("seek").setAttribute("aria-valuetext", formatTime(time));
  $("seek").style.setProperty("--played", video.duration ? time / video.duration : 0);

  const current = state.items.find((item) => !item.isMark && time >= item.start && time < item.end);
  const element = current && getElement(current);
  const previous = $("words").querySelector(".now");
  if (element === previous) {
    return;
  }

  previous?.classList.remove("now");
  element?.classList.add("now");
  // Keep the spoken word in view, unless the person is scrolling the transcript themselves.
  if (element && !video.paused && Date.now() - state.scrolledAt > 4000) {
    const box = $("words");
    const top = element.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 60) {
      box.scrollTo({ top: top - box.clientHeight / 3 });
    }
  }
}

// ---------- Saving ----------

async function saveVideo() {
  const controller = new AbortController();
  const saveLabel = [...$("saveButton").childNodes];
  state.save = controller;
  state.savedCount = state.isChecking ? countFound() : null;
  video.pause();
  showSaving(0);
  refresh();

  try {
    const { exportVideo } = await import("./exporter.js");
    const result = await exportVideo({
      file: state.file,
      ranges: state.ranges,
      beep: state.saveCover === "mute" ? null : BEEP,
      signal: controller.signal,
      onProgress: showSaving,
    });

    if (result) {
      download(result);
      showToast(`Saved ${result.name}`);
    }
  } catch (error) {
    console.error(error);
    showToast(`The video wasn't saved. ${error.message}`);
  } finally {
    state.save = null;
    $("saveButton").replaceChildren(...saveLabel);
    $("cancelSaveButton").hidden = true;
    $("openButton").hidden = false;
    refresh();
  }
}

function showSaving(fraction) {
  $("saveButton").textContent = `Saving, ${percent(fraction)}`;
  $("cancelSaveButton").hidden = false;
  $("openButton").hidden = true;
}

function download({ blob, name }) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// ---------- Helpers ----------

function formatTime(seconds, decimals = 0) {
  const scale = 10 ** decimals;
  const total = Math.floor(Math.max(0, seconds || 0) * scale + 0.0001) / scale;
  const minutes = Math.floor(total / 60);
  const rest = (total - minutes * 60).toFixed(decimals);
  return `${minutes}:${rest.padStart(decimals ? 3 + decimals : 2, "0")}`;
}

// ---------- Help, FAQ, About, Contact, Privacy and Terms ----------

const INFO_PAGES = ["help", "faq", "about", "contact", "privacy", "terms"];

function showInfo(page, historyMode) {
  const info = globalThis.CLEANCUT_INFO;
  if (!info) return;
  const name = INFO_PAGES.includes(page) ? page : "help";
  video.pause();
  document.body.dataset.view = "info";
  if (historyMode === "push") history.pushState(`info:${name}`, "");
  if (historyMode === "replace") history.replaceState(`info:${name}`, "");
  $("infoTabs").replaceChildren(
    ...INFO_PAGES.map((p) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "info-tab";
      tab.dataset.page = p;
      tab.textContent = info.tabs[p];
      if (p === name) tab.setAttribute("aria-current", "page");
      return tab;
    }),
  );
  $("infoBody").innerHTML = info[name]; // our own fixed texts from info.js
  if (name === "contact") {
    $("feedbackForm").addEventListener("submit", sendFeedback);
    $("feedbackForm").addEventListener("change", () => {
      $("fbSend").textContent = globalThis.CLEANCUT_INFO.send[feedbackVia()];
    });
  }
  if (name === "privacy") $("wipeButton").addEventListener("click", wipeSaved);
  window.scrollTo(0, 0);
}

// Feedback and complaints open a public GitHub issue with the message filled in.
// The contact form opens the visitor's own email app or WhatsApp with the message ready.
function feedbackVia() {
  return document.querySelector('input[name="fbVia"]:checked')?.value === "whatsapp" ? "whatsapp" : "email";
}

function feedbackUrl(via, type, text) {
  const info = globalThis.CLEANCUT_INFO;
  const topic = info.topic[type] || type;
  if (via === "whatsapp") {
    return `https://wa.me/${info.WHATSAPP}?text=${encodeURIComponent(`CleanCut: ${topic}\n\n${text}`)}`;
  }
  // encodeURIComponent, not URLSearchParams: mail apps don't read "+" as a space.
  return `mailto:${info.EMAIL}?subject=${encodeURIComponent(`CleanCut: ${topic}`)}&body=${encodeURIComponent(text)}`;
}

function sendFeedback(event) {
  event.preventDefault();
  const text = $("fbText").value.trim();
  $("fbErr").hidden = text.length >= 3;
  if (text.length < 3) {
    $("fbText").focus();
    return;
  }
  const via = feedbackVia();
  const url = feedbackUrl(via, $("fbType").value, text);
  if (via === "whatsapp") window.open(url, "_blank", "noopener");
  else window.location.href = url; // opens the mail app and leaves this page as it is
}

async function wipeSaved() {
  const button = $("wipeButton");
  if (button.dataset.armed !== "yes") {
    button.dataset.armed = "yes";
    button.textContent = "Press again to delete";
    setTimeout(() => {
      if (button.isConnected) {
        button.dataset.armed = "";
        button.textContent = "Delete saved data";
      }
    }, 4000);
    return;
  }
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith("cleancut."))
      .forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage is blocked, so nothing was saved there.
  }
  try {
    const names = (await globalThis.caches?.keys()) || [];
    await Promise.all(names.filter((name) => name.startsWith("cleancut")).map((name) => caches.delete(name)));
  } catch {
    // No cache storage in this browser.
  }
  state.curseWords = DEFAULT_CURSE_WORDS;
  button.dataset.armed = "";
  button.textContent = "Deleted";
  button.disabled = true;
  showToast("CleanCut's saved data was deleted from this browser.");
}

function percent(fraction) {
  return `${Math.round(fraction * 100)}%`;
}

function readSetting(name) {
  try {
    return localStorage.getItem(`cleancut.${name}`);
  } catch {
    return null;
  }
}

function writeSetting(name, value) {
  try {
    localStorage.setItem(`cleancut.${name}`, value);
  } catch {
    // Settings last only for this visit when storage is blocked.
  }
}

// ---------- Events ----------

function bindEvents() {
  $("chooseButton").addEventListener("click", () => {
    $("fileInput").click();
    warmUp();
  });
  $("homeButton").addEventListener("click", () => history.back());
  // Opening a help page drops the browser's Forward step, so return to the video directly.
  $("returnButton").addEventListener("click", () => {
    if (state.file) showEditor();
  });
  window.addEventListener("popstate", ({ state: view }) => {
    if (view === "editor" && state.file) {
      showEditor();
    } else if (typeof view === "string" && view.startsWith("info:")) {
      showInfo(view.slice(5), "none");
    } else {
      showStart();
    }
  });
  $("infoBackButton").addEventListener("click", () => {
    if (history.state && String(history.state).startsWith("info:") && history.length > 1) history.back();
    else showStart();
  });
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-info]");
    if (link) showInfo(link.dataset.info, "push");
    const tab = event.target.closest(".info-tab");
    if (tab) showInfo(tab.dataset.page, "replace");
  });
  $("openButton").addEventListener("click", () => $("fileInput").click());
  $("fileInput").addEventListener("change", ({ target }) => {
    openFile(target.files[0]);
    target.value = "";
  });

  document.addEventListener("dragover", (event) => {
    event.preventDefault();
    document.body.classList.add("dragging");
  });
  document.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) {
      document.body.classList.remove("dragging");
    }
  });
  document.addEventListener("drop", (event) => {
    event.preventDefault();
    document.body.classList.remove("dragging");
    openFile(event.dataTransfer.files[0]);
  });

  video.addEventListener("loadedmetadata", () => {
    $("seek").max = video.duration;
    $("duration").textContent = formatTime(video.duration);
    updateTime();
    refresh();
  });
  video.addEventListener("error", () => {
    if (!state.file) {
      return;
    }
    stopListening();
    state.file = null;
    showStart();
    showOpenError("This browser can't play that video. Try an MP4 or WebM file.");
  });
  video.addEventListener("timeupdate", updateTime);
  video.addEventListener("seeked", updateTime);
  video.addEventListener("click", togglePlay);
  ["play", "pause"].forEach((name) =>
    video.addEventListener(name, () => {
      $("playButton").classList.toggle("playing", !video.paused);
      $("playButton").setAttribute("aria-label", video.paused ? "Play" : "Pause");
    }),
  );

  $("playButton").addEventListener("click", togglePlay);
  $("seek").addEventListener("input", ({ target }) => seekTo(Number(target.value)));
  $("markButton").addEventListener("click", addMark);
  document.querySelectorAll('[name="cover"]').forEach((input) => {
    input.checked = input.value === state.cover;
    input.addEventListener("change", () => {
      state.cover = input.value;
      if (state.cover !== "original") {
        state.saveCover = state.cover;
      }
      updateSound();
    });
  });

  $("marks").addEventListener("click", ({ target }) => {
    const item = state.items.find(({ id }) => id === Number(target.dataset.id));
    if (item) {
      seekTo(getRange(item).start);
      select(item, { scroll: true });
    }
  });

  $("words").addEventListener("click", ({ target }) => {
    if (target.dataset.time) {
      seekTo(Number(target.dataset.time));
      return;
    }

    const item = state.items.find(({ id }) => id === Number(target.dataset.id));
    if (!item) {
      return;
    }
    // A plain word is censored right away. A censored word or an open question shows its options instead.
    if (!isCensored(item) && !isOpenQuestion(item) && !state.save) {
      item.choice = true;
    }
    if (video.paused) {
      seekTo(getRange(item).start);
    }
    select(item);
  });
  $("words").addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step || !event.target.classList.contains("word")) {
      return;
    }
    const words = [...$("words").querySelectorAll(".word")];
    const next = words[words.indexOf(event.target) + step];
    if (next) {
      event.preventDefault();
      event.target.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  });
  ["wheel", "touchmove"].forEach((name) =>
    $("words").addEventListener(name, () => (state.scrolledAt = Date.now()), { passive: true }),
  );
  $("inspector").addEventListener("click", ({ target }) => {
    if (target.dataset.action && (!state.save || target.dataset.action === "listen")) {
      handleInspectorAction(target.dataset.action);
    }
  });

  $("saveButton").addEventListener("click", saveVideo);
  $("cancelSaveButton").addEventListener("click", () => state.save?.abort());

  const dialog = $("wordListDialog");
  $("checkButton").addEventListener("click", showNextQuestion);
  $("wordListButton").addEventListener("click", () => {
    $("wordListInput").value = state.curseWords;
    dialog.returnValue = "";
    dialog.showModal();
  });
  $("resetWordsButton").addEventListener("click", () => {
    $("wordListInput").value = DEFAULT_CURSE_WORDS;
  });
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "save") {
      state.curseWords = $("wordListInput").value;
      writeSetting("curseWords", state.curseWords);
      updateItems();
      state.listener?.then((listener) => listener.search(getSpokenPhrases()));
    }
  });

  document.addEventListener("keydown", (event) => {
    const isBusy = event.target.closest?.("button, input, textarea, dialog");
    if (event.code === "Space" && !isBusy && document.body.dataset.view === "editor") {
      event.preventDefault();
      togglePlay();
    }
  });
}

// A reload always begins on the start page.
history.replaceState(null, "");
bindEvents();
followPlayback();
