# CleanCut: AI Video Profanity Censor

CleanCut is a web app that finds swear words in a video and mutes or bleeps them. It transcribes the video, marks every detected word with its timestamps, and lets you preview and export the censored version.

Everything runs inside the browser. There is no server, account or API key, and the video never leaves your device.

Built during software development training at the Near East University IT Center (July–August 2026).

## Try it

Open **[yaseen369.github.io/CleanCut](https://yaseen369.github.io/CleanCut/)** and drop in a video.

## Features

- Finds swear words by itself as soon as you open a video, including phrases and disguised spellings
- The transcript is the editor: click a word to censor it, click a censored word to hear it, adjust its timing or leave it in
- Covers words with a beep or silence, and lets you compare with the original sound
- Marks any other moment by hand
- Saves a clean MP4 or WebM in seconds. The picture is copied without quality loss where the format allows it
- Uses your own word list if you want one
- Works on phones, with the keyboard, and in light and dark mode

## Tech stack

| Part | Technology |
| --- | --- |
| App | HTML, CSS, JavaScript |
| Speech to text | Whisper base (English), run with Transformers.js and ONNX Runtime in a Web Worker (WebAssembly) |
| Preview and saving | Web Audio API, WebCodecs through Mediabunny |

## How it works

1. The browser decodes the video's sound to 16 kHz mono audio.
2. A background worker cuts the audio at quiet moments into pieces of up to 28 seconds, skips silence, and runs Whisper on each piece to get timestamped words.
3. The words are checked against the profanity list, which you can change on the page.
4. During playback the page checks the current time against the matches and mutes the audio or plays a beep.
5. Saving copies the picture into a new file and encodes the sound again with the matches covered.

The first transcription loads about 90 MB (the speech engine and model). The browser then keeps the model for next time.

## Limits

- English speech only.
- Whisper base is a small model, so it can miss or mishear words, especially with music, noise or strong accents. Check the result before you publish a video.
- Speed depends on the device. Very large videos may not fit in the browser's memory.
- Saving needs a browser with WebCodecs audio support, such as a current Chrome, Edge or Firefox.

## Project structure

```
docs/               The whole website (GitHub Pages serves this folder)
  index.html, styles.css, app.js
  matcher.js        Finds curse words in the transcript
  transcriber.js    Speech recognition worker
  exporter.js       Writes the clean video
  models/, vendor/  Bundled speech model and libraries
serve.js            Small local web server
tests/              matcher.test.js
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
npm test            # profanity matcher: phrases and disguised spellings
npm run check       # syntax check
```

## Author

Yaseen Abdelrhman · [GitHub](https://github.com/yaseen369) · [LinkedIn](https://www.linkedin.com/in/yaseen-abdelrhman-905aaa253)
