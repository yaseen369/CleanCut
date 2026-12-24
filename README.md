# CleanCut: AI Video Profanity Censor

CleanCut is a web app that finds swear words in a video and mutes or bleeps them. It transcribes the video, marks every detected word with its timestamps, and lets you preview and export the censored version.

Everything runs inside the browser. There is no server, account or API key, and the video never leaves your device.

Built during software development training at the Near East University IT Center (July–August 2026).

## Try it

Open **[yaseen369.github.io/CleanCut](https://yaseen369.github.io/CleanCut/)** and drop in a video.

## Features

- Finds swear words by itself as soon as you open a video. It searches the sound itself, so it also catches words that the transcript misspells
- Double-checks the video at two other speeds in the background while you already edit, and asks you about the few words it isn't sure of
- The transcript is the editor: click a word to censor it, click a censored word to hear it, adjust its timing or leave it in
- Covers words with a beep or silence, and lets you compare with the original sound
- Marks any other moment by hand
- Saves a clean MP4 or WebM in seconds. The picture is copied without quality loss where the format allows it
- Uses your own word list if you want one
- Lets you go back to the start page and return without losing your work
- Works on phones, with the keyboard, and in light and dark mode
- Help, FAQ, About, Contact, Privacy and Terms pages, with a way to send feedback

## Tech stack

| Part | Technology |
| --- | --- |
| App | HTML, CSS, JavaScript |
| Speech to text | NVIDIA Parakeet 110M (English), run with ONNX Runtime in Web Workers (WebAssembly) |
| Preview and saving | Web Audio API, WebCodecs through Mediabunny |

## How it works

1. The browser decodes the video's sound to 16 kHz mono audio.
2. The loudness is evened out, so quiet speech next to loud parts is heard too. Several background workers then share the audio in overlapping parts. For every 0.08 seconds, the speech model says how likely each piece of a word is.
3. A small second network turns this into the transcript. The worker also checks how well every word on the profanity list fits the sound, so a swear word is found even where the transcript has another spelling. You can change the list on the page.
4. The workers then listen to everything twice more, once faster and once slower, because a word that is hard to make out at one speed is often clear at another. Clear finds are covered. Uncertain ones become a question.
5. During playback the page checks the current time against the matches and mutes the audio or plays a beep.
6. Saving copies the picture into a new file and encodes the sound again with the matches covered.

The first transcription loads about 150 MB (the speech engine and model). The browser then keeps the model for next time.

The worker count depends on the device: up to three on computers with at least 4 cores and 8 GB of memory, one on phones.

## Limits

- English speech only.
- It can miss words, and the transcript can contain misspellings, especially when several people talk at once or with strong accents. Check the result before you publish a video.
- No speech recognition finds every word. In a test with 2,268 short recordings in many accents, it covered 95% of 962 swear words, also in recordings where they are hard to hear. In 64 clips from online videos it covered 70 of 73. The limits in `judge.js` were tuned on the first set.
- It sometimes covers a word that sounds similar, such as the name "Cox". Click the word to leave it in.
- Speed depends on the device. Very large videos may not fit in the browser's memory.
- Saving needs a browser with WebCodecs audio support, such as a current Chrome, Edge or Firefox.

## Project structure

```
docs/               The whole website (GitHub Pages serves this folder)
  index.html, styles.css, app.js
  matcher.js        Finds curse words in the transcript
  listener.js       Shares the sound among several workers
  listener-worker.js  Runs the speech model on one part of the sound
  model.js          Downloads the speech model and keeps it in the browser
  leveler.js        Makes quiet speech as loud as the rest
  features.js       Prepares the sound for the speech model
  writer.js         Writes the transcript from what the model heard
  spotter.js        Finds curse words in the sound
  speed.js          Makes the sound faster or slower for the double-check
  judge.js          Decides which finds count and which become a question
  exporter.js       Writes the clean video
  models/, vendor/  Bundled speech model and libraries
serve.js            Small local web server
tests/              matcher.test.js, spotter.test.mjs, leveler.test.mjs, writer.test.mjs, judge.test.mjs
```

## Run it locally

You only need Node.js 18+. There is nothing to install.

```bash
npm start           # then open http://localhost:3000
```

## Deploy it

The `docs` folder is a static site, so any static host works. On GitHub Pages: **Settings > Pages > Deploy from a branch**, then choose `main` and `/docs`.

## Tests

```bash
npm test            # finding words in the transcript and in the sound
npm run check       # syntax check
```

## Author

Yaseen Abdelrhman · [GitHub](https://github.com/yaseen369) · [LinkedIn](https://www.linkedin.com/in/yaseen-abdelrhman-905aaa253)
