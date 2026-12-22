# Bundled third-party files

These are stored here so CleanCut runs without contacting any other site.

| File | Source | License |
| --- | --- | --- |
| `onnxruntime.js` | `dist/ort.wasm.bundle.min.mjs` from `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 | MIT |
| `ort-wasm-simd-threaded.wasm` | `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 | MIT |
| `mediabunny.js` | `mediabunny` 1.66.8, only the parts that `exporter.js` imports, bundled with esbuild | MPL-2.0 |
| `schibsted-grotesk.woff2` | `@fontsource-variable/schibsted-grotesk` 5.3.1 | OFL-1.1 |
| `../models/parakeet-110m` | [`nvidia/parakeet-tdt_ctc-110m`](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) by NVIDIA, converted to ONNX by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/) |

What was changed in the model files:

- `model.int8.onnx` comes from `sherpa-onnx-nemo-parakeet_tdt_ctc_110m-en-36000-int8`. It has one more output: the input of the last convolution, which `writer.js` needs. It is split into three parts, because GitHub allows files of up to 100 MB. `model.js` joins them again.
- `memory.int8.onnx` and `joiner.int8.onnx` are `decoder.onnx` and `joiner.onnx` from `sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000`, reduced to 8 bits with ONNX Runtime's `quantize_dynamic` (signed for the first, unsigned for the second).
- `tokens.json` holds the word pieces from the original `tokens.txt`.
