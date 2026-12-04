# Stack

**Signal Deck** (`index.html`) is a single-file web app that shows audio visually and pulls audio out of media files. It has no build step, no framework and no dependencies. You open the HTML file in a browser and it runs.

## At a glance

| Layer | Choice |
|---|---|
| Language | Plain HTML, CSS and JavaScript (ES2015+), all in `index.html` |
| Framework | None |
| Build / bundler | None |
| Package manager | None, so there is no `package.json` |
| Fonts | Bricolage Grotesque from Google Fonts, with system fonts as the fallback |
| Hosting | Any static host (GitHub Pages, Netlify, or opening the file directly) |
| Backend | None. Everything runs in the browser |

## Browser APIs

- **Web Audio API**: `AudioContext`, `AnalyserNode` (FFT through `fftSize`), `createMediaElementSource`, `createMediaStreamSource` and `createMediaStreamDestination` for analysis and routing. `decodeAudioData` decodes audio for export.
- **Canvas 2D**: `getContext("2d", { alpha: false })` draws the visualizers (spectrum, scope, radial, spectrogram and "tide") plus RMS/dB meters, on a `requestAnimationFrame` loop.
- **Media Capture**: `getUserMedia` for microphone input.
- **HTML media**: `<video>` and `<audio>` elements play the loaded file. File input accepts mp3, m4a, aac, wav, flac, ogg, opus, mp4, mov, webm, mkv and 3gp.
- **MediaRecorder + `canvas.captureStream()`**: records the visualizer to video. It picks the first supported format in this order: `video/mp4;codecs=avc1`, `video/mp4`, `video/webm;codecs=vp9`, `vp8`, `webm`.
- **WAV encoder**: written by hand (`encodeWav`). It exports trimmed audio as `audio/wav`.
- **Web Share API / Blob download**: `shareFile` and `saveBlob` hand off exported files.

## Styling

- CSS custom properties hold the design tokens: ink `#16191d`, deck `#21262c`, ivory `#ece6da`, amber `#e8a33d`, signal `#c8513b` and sage `#7e9183`.
- Mobile first, with `viewport-fit=cover` and `safe-area-inset` padding.
- Numbers use tabular figures (`font-variant-numeric: tabular-nums`).
