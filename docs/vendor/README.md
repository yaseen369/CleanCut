# Bundled third-party files

These are stored here so CleanCut runs without contacting any other site.

| File | Source | License |
| --- | --- | --- |
| `onnxruntime.js` | `dist/ort.wasm.bundle.min.mjs` from `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 | MIT |
| `ort-wasm-simd-threaded.wasm` | `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 | MIT |
| `mediabunny.js` | `mediabunny` 1.66.8, only the parts that `exporter.js` imports, bundled with esbuild | MPL-2.0 |
| `schibsted-grotesk.woff2` | `@fontsource-variable/schibsted-grotesk` 5.3.1 | OFL-1.1 |
| `../models/parakeet-ctc-110m` | [`nvidia/parakeet-tdt_ctc-110m`](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by NVIDIA, CTC branch, converted to 8-bit ONNX by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (`sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8`) | [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) |

The model is split into three parts, because GitHub allows files of up to 100 MB. `transcriber.js` joins them again. `tokens.json` holds the word pieces from the original `tokens.txt`.
