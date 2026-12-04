# Verify Ash’s recordings offline

From the game root, point the checker at the downloaded or mastered voice files. It recognises names such as `TEE-002.mp3` and `ash_tee_002.wav`. The tools used on this build were FFmpeg, whisper.cpp v1.5.5 and the English Whisper base model. Recognition runs locally, independently of the script and without a voice-service key.

```sh
python3 tools/ash-recording/qa_speech.py richmond/assets/ash \
  --cli /path/to/whisper.cpp/main \
  --model /path/to/ggml-base.en.bin \
  --report /path/to/voice-checks
```

The default recording bank includes the spoken copy and acting directions, enabling checks for three-word fragments of a direction that appear in a take. Use `--bank` to verify an alternative version. CSV and JSON reports keep the raw recognition, approved wording, insertions and substitutions, word error rate and a listening queue. The script caches transcripts by cue ID, audio digest, model digest and CLI digest. Rerun after new clips arrive or after replacing a take.

Start listening with the `priority_listen` group. The `listen` group includes smaller wording differences. `soundalike_or_number` covers a narrow set of spelling equivalents, for example *tees* and *tease*. A word match confirms recogniser agreement on the words. Timing, acting, pronunciation and comic delivery still need listening.

The tested [base English model](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.en.bin) has SHA-256 `a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002`. The [whisper.cpp v1.5.5 release](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.5.5) builds its local CLI with `make main`. A larger independent English model can be supplied for a second read.
