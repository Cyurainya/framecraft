# Framecraft

Framecraft is a local video creation workbench. Upload a reference video and identity photos, choose a KKone video model, then use the Hypit Runtime to submit and follow a generation job. The Hypit Skill is a Codex authoring guide, so it does not appear as a separate feature panel inside the site.

## Requirements

- Node.js 20 or later
- FFmpeg available at `/opt/homebrew/bin/ffmpeg` when using Muse
- A KKone API key with access to the selected model

## Run locally

```bash
npm install
npm run workbench
```

Open <http://127.0.0.1:4173>, choose **连接 KKone** to save your API key in the local system credential store, upload your reference video and identity photos, then select a model and generate.

The default model is Muse. Muse accepts up to four image references, supports 10, 20, 30, or 40 second outputs, and does not accept video references. Framecraft extracts a style board from the uploaded video for Muse. Other listed models can use the uploaded video directly as a reference.

## Privacy and media

API keys are saved through Hypit's local credential store. Do not put API keys in project files or commit them. Uploaded work files are kept under `productions/personal-fashion-film/workbench-jobs/` on the local machine. KKone's temporary upload URLs are used to provide reference assets to the generation API.

Personal videos, identity photos, local analysis files, and Hypit runtime state are excluded from this repository. Upload your own media through the workbench.

## Models

- `video-v3` · 720p, per-second billing
- `muse（按秒计费）` · 720p, per-second billing
- `video-v3-720P（按条计费）` · 720p, per-generation billing
- `video-v2` · 720p

Model capabilities and task status routes follow KKone's published model documentation. The workbench uses Hypit for authoring, submission, and task execution.
