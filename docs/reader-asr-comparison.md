# Reader speech recognition: preliminary laptop trial

This note preserves aggregate results from a desktop/laptop reading trial for future model searches. It contains no book title, page text, transcript, audio, account details, or raw diagnostic log.

## Method and results

One reader read two different pages with each model. The number below is **words highlighted by the reader / reference words on those pages**. It measures the current highlighting pipeline, including speech recognition and text matching. It is not a word error rate or a pronunciation score.

| Model | Highlighted / reference | Coverage |
| --- | ---: | ---: |
| Sherpa ONNX streaming | 381 / 469 | 81% |
| Whisper Base | 209 / 503 | 42% |
| Moonshine Small streaming | 334 / 498 | 67% |
| Moonshine Medium streaming | 291 / 438 | 66% |

Moonshine improved after its first page: Small highlighted 210 / 263 words (80%) on page two; Medium highlighted 196 / 262 (75%). The first model load took roughly 24 seconds for Small and 35 seconds for Medium; later starts were under a second. These are approximate observations from this trial, not standardized benchmarks.

## Decision and next trial

Keep Sherpa for live book highlighting. Remove the Moonshine downloads and the model switching and diagnostic controls from the reader. Whisper Base remains available for lesson speech tasks.

The pages differed between models, so the percentages do not establish which recognizer has the lowest transcription error. A future laptop trial should read the **same short passage** with each candidate using the same microphone and browser. Compare highlighted word coverage, skipped or wrongly highlighted words, time to first highlight, first load time, and warm start time. If pronunciation feedback is needed, evaluate it separately from transcription and highlighting.
