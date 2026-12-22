# Bundled third-party files

These are stored here so CleanCut runs without contacting any other site.

| File | Source | License |
| --- | --- | --- |
| `transformers.js` | `@huggingface/transformers` 4.3.2, bundled with the WebAssembly build of `onnxruntime-web` | Apache-2.0, MIT |
| `ort-wasm-simd-threaded.wasm` | `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 | MIT |
| `mediabunny.js` | `mediabunny` 1.66.8, only the parts that `exporter.js` imports, bundled with esbuild | MPL-2.0 |
| `schibsted-grotesk.woff2` | `@fontsource-variable/schibsted-grotesk` 5.3.1 | OFL-1.1 |
| `../models/whisper-base.en` | `onnx-community/whisper-base.en_timestamped` at `fa239a4`, 8-bit, converted from OpenAI Whisper | See the [original model](https://huggingface.co/openai/whisper-base.en) |

`transformers.js` was built with:

```bash
npm install @huggingface/transformers@4.3.2 esbuild
npx esbuild node_modules/@huggingface/transformers/dist/transformers.web.js \
  --bundle --minify --format=esm --platform=browser --legal-comments=eof \
  --alias:onnxruntime-web/webgpu=./node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs \
  --outfile=docs/vendor/transformers.js
```
