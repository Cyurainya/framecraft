# Brief

Create a personal version of the supplied short fashion transformation video. Use the user's uploaded portraits to replace the model's identity while closely following the original video's visual language, shot rhythm, styling changes, and digital effects.

Reference video: `references/original/roctQpMEyQsaCN8S.mp4`, copied from `/Users/yanniscyu/Downloads/roctQpMEyQsaCN8S.mp4`.

## Settled direction

- The user's four uploaded portraits in `assets/identity/` are the identity references.
- Preserve the original's teal/cyan color treatment, dark futuristic setting, tracking graphics, glitch transitions, framing changes, fast fashion montage, and face-led closing beat.
- Replace the visible person's identity with the user. Retain the original look sequence and performance as closely as the selected video model allows.
- Use Hypit with KKone's unified video API. The selected model is `muse（按秒计费）`, at 720p, square, for 10 seconds.
- No spending cap was specified. Use the user's KKone account for the requested generation.
- Enter the API key through Hypit's local credential prompt. Never put the key in chat, source files, or project notes.

## Known model behavior

KKone's model catalogue lists `muse（按秒计费）` as supporting 720p, 1:1, fixed durations of 10, 20, 30, or 40 seconds, and up to 4 image references. It does not accept video or audio references. To stay within that limit, the request uses a style contact sheet and three of the user's portraits. Muse will generate a new sequence from those still references and the written direction, so it cannot copy the source video's exact shot timing or movements.

## Current status

Four identity photos are present and the original video is stored as a project reference. The Muse request uses the contact sheet and three identity photos. The project Provider draft and Run are in place. Its model-specific status-query path still needs to be verified before a generation can be submitted. No API credential has been entered and no generation has been submitted.
