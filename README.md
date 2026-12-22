# CleanCut: AI Video Profanity Censor

CleanCut is a web app that finds swear words in a video and mutes or bleeps them. You upload a video, the server transcribes it with OpenAI Whisper, and the app marks every detected word with its exact timestamps. You can then preview the censored version and export it.

Built during software development training at the Near East University IT Center (July–August 2026).

## Features

- Upload a video and get a full transcript from Whisper (`openai/whisper-large-v3` via the Hugging Face Inference API)
- Detect profanity with word-level start and end times, including multi-word phrases and disguised spellings that swap letters for symbols
- Preview the original or the censored video, with each word muted or replaced by a beep
- Export the censored video as a WebM file
- Keep the API key on the server, never in browser code

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | HTML, CSS, JavaScript, Web Audio API, Canvas API, MediaRecorder API |
| Backend | Node.js, Express, Multer |
| Audio | ffmpeg (`ffmpeg-static`) |
| Speech-to-text | Hugging Face Inference API, Whisper large-v3 |

## How it works

1. The browser keeps the video for preview and sends a copy to `POST /api/transcribe`.
2. The server extracts the audio with ffmpeg, splits it into chunks and sends each chunk to Whisper for timestamped transcription.
3. The transcript is checked against a profanity list. The server returns the transcript and every match with its start and end seconds.
4. During playback the browser checks the current time against those ranges and mutes the audio or plays a generated beep.
5. Export records the edited playback in real time and saves it as WebM.

## Project structure

```
frontend/   index.html, styles.css, app.js   (browser UI and playback logic)
backend/    server.js, limits.js              (Express server, ffmpeg, Whisper calls, matching, usage limits)
tests/      matcher.test.js, limits.test.js   (profanity matcher and usage limit tests)
render.yaml                                   (Render hosting setup)
```

## Run it locally

Requirements: Node.js 20+ and a Hugging Face access token.

```bash
npm install
cp .env.example .env      # then put your token in .env
npm start                 # opens http://localhost:3000
```

`.env` settings:

```env
HUGGINGFACE_API_KEY=hf_your_hugging_face_token_here
HUGGINGFACE_MODEL=openai/whisper-large-v3
PORT=3000
```

## Deploy it

CleanCut needs a host that runs Node.js, because ffmpeg and the API key live on the server. Static hosts such as GitHub Pages cannot run it. `render.yaml` sets it up on [Render](https://render.com):

1. In Render, choose **New > Blueprint** and connect this repository.
2. Enter your Hugging Face token when Render asks for `HUGGINGFACE_API_KEY`. Never commit it.
3. Deploy, then open the URL Render gives you.

On other Node hosts, build with `npm ci`, start with `npm start`, and set `NODE_ENV=production` and `HUGGINGFACE_API_KEY`.

With `NODE_ENV=production` these limits apply. Change them with environment variables:

| Variable | Default | Limits |
| --- | --- | --- |
| `MAX_UPLOAD_BYTES` | 104857600 (100 MB) | Upload size |
| `MAX_VIDEO_SECONDS` | 180 | Video length |
| `MAX_CONCURRENT_JOBS` | 1 | Videos processed at once |
| `REQUESTS_PER_HOUR` | 5 | Attempts per visitor per hour |
| `DAILY_AUDIO_SECONDS` | 1800 (30 min) | Audio transcribed per day, all visitors together |
| `TRUST_PROXY_HOPS` | 0 (`render.yaml` sets 1) | Proxies in front of the app, used to find the visitor's IP |

The counters are kept in memory and reset when the server restarts, including when a free host puts it to sleep. Set a spending limit on your Hugging Face account as well.

## Tests

```bash
npm test                  # profanity matcher and usage limits
npm run check             # syntax check for server and frontend code
```

## Author

Yaseen Abdelrhman · [GitHub](https://github.com/yaseen369) · [LinkedIn](https://www.linkedin.com/in/yaseen-abdelrhman-905aaa253)
