# Execution plan · KKone Muse

## Goal

Generate a 10-second, square, 720p fashion transformation video featuring the user in the teal/cyan futuristic style of the supplied reference.

## Model and reference constraints

- KKone model: `muse（按秒计费）` through `POST https://api.kkone.vip/v1/video/generations`.
- The public catalogue lists fixed durations of 10, 20, 30, or 40 seconds, 720p, supported 1:1 output, and up to 4 image references.
- This Muse model accepts no video or audio references. Use the original contact sheet as a style board and three user portraits as identity references.
- The source video remains in the project for comparison. The generated video will interpret its style and described montage rhythm, without transferring exact shot timing or movement.

## Phases

### 1. Prepare and validate

- Build the project Provider and validate the Hypit Run.
- Verify Muse's task-status query endpoint. The public docs state the query URL is model-specific and do not list Muse's exact path.

### 2. Connect the account

- Run `hypit auth login kkone.video` from the project terminal.
- Enter the API key only into Hypit's secure local prompt. It is stored in the local credential store.
- Confirm credential presence without displaying the key.

### 3. Generate and review

- Submit one 10-second, square, 720p Muse request with the style contact sheet and three uploaded portraits.
- Poll completion and save the result promptly because generated result URLs are temporary.
- Review facial consistency, teal/cyan style, fashion changes, tracking overlays, glitches, and closing close-up.

## Current blockers

- The user has not yet entered the API key into Hypit's local credential prompt.
- The exact Muse task-status query path remains undocumented in the public docs. The configured path is a provisional value and must be verified with a read-only status request before generation.
