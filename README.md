# ClipCaption.sn

A local video caption editor for short clips. Generate a transcript with Whisper or sync a prepared script to speech, adjust individual words, and export an animated MP4 or plain SRT subtitles.

**React + TypeScript · Python · faster-whisper · FFmpeg**

The editor runs in your browser. Transcription and video processing run on your computer. No account, database or paid API key is required.

## Quick start on Windows

Install Python (3.11 recommended), Git and a recent [FFmpeg build](https://ffmpeg.org/download.html) with libx264. Add the folder containing both FFmpeg and FFprobe to your PATH, then open a new PowerShell terminal.

### 1. Get the project and check your tools

```powershell
git clone https://github.com/shrikant-r09/ClipCaption.git ClipCaption.sn
cd ClipCaption.sn
python --version
ffmpeg -version
ffprobe -version
```

If you already have the project, open a terminal in the folder containing `Start.cmd` and skip the clone.

### 2. Install the speech engine and download the model once

```powershell
python -m pip install faster-whisper numpy
python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"
```

The second command caches the multilingual Base model for your user account. It requires internet access. The app looks for a local model when generating captions. If you already have a compatible faster-whisper model, set `$env:CC_MODEL` to its folder and launch from the same terminal.

### 3. Launch the editor

```powershell
.\Start.cmd
```

Open [localhost on port 8765](http://127.0.0.1:8765) in Chrome or Edge if the browser does not open automatically. Keep the terminal open. Press **Ctrl+C** to stop the server. For later sessions, double-click `Start.cmd` if the same Python environment is available.

The compiled editor ships as `app.js`. Node.js is only needed to change or rebuild the frontend.

## Caption a clip

1. Open a video up to **90 seconds and 2 GB**. If playback stutters or audio is missing, choose **Use lighter preview**. Exports still use the original clip.
2. Choose a language or **Auto** and generate a draft. If you have a script, paste it and choose **Sync script to audio**. Unmatched words receive estimated timings.
3. Click a word to seek, correct its text or adjust its timing. Listen through orange-underlined words and language changes.
4. Choose a font preset, emphasis and animation. Use **Follow speech** to move the highlight or **Picked word** to accent a starred word. Motion options include Rise, Fade and Pop.
5. Save the words before closing the tab, then choose an export format.

Hindi and Hinglish use different prompts with the same Hindi decoder. The writing system may vary. Marathi support is experimental. For a larger model, run `Install-Turbo.cmd` once and select **Large v3 Turbo**. Allow several GB of disk space.

## Save and export

| Output | What you get |
| --- | --- |
| Words JSON | Editable words, timings and stars. Reload alongside the same video. Save project to keep styles. |
| SRT | Grouped, timed subtitles without fonts, highlights or animation. |
| MP4 · Match source | Burned-in captions with source dimensions and frame timing for regular SDR clips. Video is re-encoded as H.264 at CRF 16. |
| MP4 · Vertical | A padded 1080 × 1920 video at 30 fps, encoded as H.264 at CRF 18. |

Caption animation updates at 30 Hz even on 60 fps video. Match source copies AAC audio and converts other audio to AAC. **HDR is not preserved.** High-resolution exports can take longer than the clip itself.

## Privacy and hosting

Use trusted files and keep the Python server on the loopback address. Do not expose it publicly. Optional Google Fonts loading contacts Google. Offline font substitutes are available.

A static Vercel deployment can serve the editor. Browser speech uses Whisper Base via Transformers.js in a worker for playable clips up to 500 MB. Select the language. Script words without matching audio anchors receive estimated timings. Lighter previews and MP4 exports require the Windows backend.

## Development

With Node.js and npm installed, run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run build
```

The build bundles `studio.tsx` into `app.js` with esbuild. The strict type check runs separately. Restart the server and refresh the browser after rebuilding.

| File | Purpose |
| --- | --- |
| `studio.tsx`, `index.html` | React editor, caption preview and page styles |
| `server.py` | Local HTTP server, preview conversion and MP4 rendering |
| `speech.py`, `script_align.py` | Speech recognition and script timing |
| `api.py` | Optional FastAPI entry point |
| `test_script.py` | Script timing checks using an external eight-second speech clip |

To use FastAPI, install `fastapi` and `uvicorn`, stop the default server and run `python -m uvicorn api:app --host 127.0.0.1 --port 8765`.

The repository uses an allowlist in `.gitignore`. Add new source paths there before staging. Keep personal clips, transcripts, model files and exports outside version control.

Local projects

Use Start.cmd for username/password accounts and My projects. Click Save project after editing. Projects store video copies and settings in local-data. Never publish this directory. Account separation applies inside the app only. Files are not encrypted. No password recovery or cloud sync. Opening or saving resets the 30-day inactivity timer. Cleanup runs at startup and every ten minutes while running. Delete removes the stored copy and settings. Optional Google fonts may need reloading. The optional FastAPI adapter does not provide accounts. The Vercel build uses separate Supabase email accounts and private project metadata (cloud.sql). Videos stay on device. Continue editing uses an optional browser copy keyed by account and project. Relink the original once for older projects, on another device or after eviction. Expired copies are pruned when the site runs. Cloud expiry is enforced after 30 inactive days, with hourly cleanup. Public confirmation emails require custom SMTP. The browser uses a publishable key only. Run python test_projects.py to test local persistence.
Web roles use roles.sql after cloud.sql. Replace the owner placeholder privately before applying to a fresh database. Keep email confirmation enabled. Only the pinned owner can delegate admin rights. Pausing blocks cloud data access, not login or guest editing. Retention continues.
