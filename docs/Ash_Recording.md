# Record or recover the complete Ash voice bank

Run the commands from the folder that contains `serve.py`. The master has 166 approved cues and 13,158 spoken characters. Its 12 audition cues contain 933 spoken characters. This tool also covers the reserve lines so the recording master can be completed before every gameplay trigger is available.

The selected voice is **Danny – Thick Australian Accent**, ID `dSX8MUEljgxrFygPwhF5`. The connective performance is an older Australian brother talking quietly beside Boofie. Keep his technical golf observations clear and his punchlines dry. The exact spoken text, delivery notes, prerequisites and audition order are in `tools/ash-recording/Ash_Cue_Bank.json`. The accompanying performer guide is the original from the recording pack. On every run the tool compares the full script with the game’s live cue bank.

## Resume an existing recording session

Requires Python 3 on macOS or Linux. FFmpeg’s `ffprobe` measures MP3 and Ogg durations. PCM WAV inspection works with Python alone. For a missing local dependency on a Mac with Homebrew, run `brew install ffmpeg`.

```sh
python3 tools/ash-recording/ash_recording.py plan --report ash-inventory.json
python3 tools/ash-recording/ash_recording.py recover
python3 tools/ash-recording/ash_recording.py install
```

`plan` uses local files and needs no account. `recover` searches Danny’s ElevenLabs history, downloads exact matches, and makes zero speech-generation requests. It accepts the exact approved line as plain text or with one of the three recorded prefixes, `[slowly] [dryly]`, `[slowly] [under his breath]` or `[slowly] [reluctantly impressed]`. An optional `selected-prompts.json` beside the exporter maps a cue ID to the precise connector prompt chosen in production. This additionally recognizes that cue’s exact inline direction and punctuation. Recovery prefers its chosen prompt over a newer standard performance. All other matches require the complete editorial line, including its punctuation. The voice ID is checked throughout. An existing receipt with a history or request ID pins recovery to that original take. `install` copies the available audio into `richmond/assets/ash/` without overwriting a different performance and runs `tools/index-ash-takes.py`. The game receives the decoded container duration including its tail.

The network commands use an ElevenLabs API key with the appropriate account access. On a Mac terminal, the tool prompts for it without echoing. An existing `ELEVENLABS_API_KEY` environment variable also works. The ChatGPT connector’s login stays with the connector. The local key is never written to the project, game or receipts. Use `import` when a connector or Studio download is already on disk.

## Import downloaded takes without a network connection

```sh
python3 tools/ash-recording/ash_recording.py import --files ~/Downloads/Ash-Takes
python3 tools/ash-recording/ash_recording.py install
```

A file may use its production stem, such as `ash_tee_002.mp3`, or its cue ID, such as `TEE-002.wav`. Supported containers are MP3, WAV and Ogg. For arbitrary download names, save a JSON object such as `{"TEE-002": "Danny - first tee.mp3"}` and add `--map take-names.json`. The selected filename identifies an imported take. Listen once to confirm it contains the assigned line.

## Record only the missing lines

```sh
python3 tools/ash-recording/ash_recording.py record --audition --limit 1
python3 tools/ash-recording/ash_recording.py record
python3 tools/ash-recording/ash_recording.py install
python3 tools/build-quickplay.py ../Putt_Putt_Give_Ash_Recorded.html
```

`record` can consume ElevenLabs credits. It skips valid local and installed audio, recovers matching existing recordings from history, then makes a single new speech request per remaining cue. The first command limits new generation to one audition take. The second covers the entire bank, including any unrecorded auditions. Raw character counts exclude direction tags and do not estimate a price.

The connected audition used `eleven_v4`. For local generation the CLI queries the account’s speech models, selects `eleven_v4` if returned, otherwise `eleven_v3`, then `eleven_multilingual_v2`. New v3 and v4 requests send the cue’s chosen connector prompt verbatim when available, otherwise they use the default `[slowly] [dryly]` direction. The multilingual fallback sends only the original spoken copy. The exact request text and chosen model are written into each receipt. To require the connected model, add `--model eleven_v4`. `--ids TEE-002,ARC-013` selects individual cues. A key without access to generation history can use `record --skip-history` after its existing downloads have been imported.

The API output is 44.1 kHz MP3 at 128 kbps from the official conversion-with-timestamps endpoint. Raw and normalized character timings are retained when returned. The runtime reads the measured audio duration from its index. The last aligned character can finish before the file does. After installing, rebuild the standalone HTML with the project’s quickplay builder using the desired output filename.

## Receipts and interrupted jobs

By default the take archive sits in `Ash_Recording_Work/` next to the game folder. Keep this directory across runs. Use the same `--work DIRECTORY` on every command if relocating it. Each cue has its own audio file, SHA-256 fingerprint and receipt. The archive preserves returned timing information independently of the game. Keep recorded takes and receipts together when moving a project.

The process writes its pending marker before the paid POST. A successful response is staged before audio processing so a restart can finish locally. A timeout or interruption of uncertain status stops further submissions for that cue. First run `recover --ids TEE-002`, or import the original download. If the provider has no stored take and a new request is intended, use `record --ids TEE-002 --retry-uncertain TEE-002`. The CLI sends no automatic retries for uncertain paid requests. A second writer using the same archive is excluded.

The offline regression tests exercise HTTP fixtures, real temporary audio decoding, history pagination, exact script matching, protection against duplicate generation, and compatibility with the game indexer.

```sh
python3 -m unittest discover -s tools/ash-recording -p 'test_*.py'
```

Official REST references cover speech with timing, history search and the original audio download. [Speech with timing](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) · [Generation history](https://elevenlabs.io/docs/api-reference/history/list) · [Download a history item](https://elevenlabs.io/docs/api-reference/history/get-audio)
