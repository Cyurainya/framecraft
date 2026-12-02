import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { basename, extname, join, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = join(ROOT, "workbench");
const PRODUCTION = join(ROOT, "productions", "personal-fashion-film");
const PROFILE = join(ROOT, "hypit.runtime.json");
const JOBS = join(PRODUCTION, "workbench-jobs");
const CLI = join(ROOT, "node_modules", ".bin", "hypit");
const PORT = Number(process.env.WORKBENCH_PORT || 4173);
const jobs = new Map();

const models = [
  { id: "MiniMax-H3", label: "MiniMax-H3 · 1080p / 独立协议", ratios: ["16:9", "9:16", "1:1", "2:3", "3:2", "3:4", "4:3", "21:9"], min: 4, max: 15, images: 9, videos: 3, billing: "按分辨率计费", videoReference: true, protocol: "openai-video", supported: false, note: "使用 /v1/videos 独立协议，当前工作台暂未启用" },
  { id: "muse（按秒计费）", label: "muse · 720p / 按秒", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], durations: [10, 20, 30, 40], images: 4, videos: 0, billing: "按秒计费", videoReference: false },
  { id: "video-v2", label: "video-v2 · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 4, max: 15, images: 9, videos: 3, billing: "按条计费", videoReference: true },
  { id: "video-v2-特价版", label: "video-v2-特价版 · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 2, max: 15, images: 9, videos: 3, billing: "按条计费", videoReference: true },
  { id: "video-v2-fast", label: "video-v2-fast · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 4, max: 15, images: 9, videos: 3, billing: "按条计费", videoReference: true },
  { id: "video-v3", label: "video-v3 · 720p / 按秒", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 5, max: 30, images: 30, videos: 10, billing: "按秒计费", videoReference: true },
  { id: "video-v3-480p", label: "video-v3-480p · 480p / 按秒", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 5, max: 30, images: 30, videos: 10, billing: "按秒计费", videoReference: true },
  { id: "video-v3-720P（按条计费）", label: "video-v3-720P · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 5, max: 30, images: 30, videos: 10, billing: "按条计费", videoReference: true, maxReferenceSeconds: 15 },
  { id: "video-v3-特价版", label: "video-v3-特价版 · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 4, max: 30, images: 9, videos: 3, billing: "按条计费", videoReference: true },
  { id: "wan-3-480", label: "wan-3-480 · 480p / 按秒", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 5, max: 30, images: 10, videos: 5, billing: "按秒计费", videoReference: true },
  { id: "muse（按条计费）", label: "muse · 固定 10 秒 / 按条", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], durations: [10], images: 10, videos: 10, billing: "按条计费", videoReference: true },
  { id: "wan3-720", label: "wan3-720 · 720p / 按秒", ratios: ["1:1", "16:9", "9:16", "4:3", "3:4"], min: 5, max: 30, images: 10, videos: 5, billing: "按秒计费", videoReference: true },
  { id: "wan3.0-480（按条计费）", label: "wan3.0-480 · 480p / 按条", ratios: ["16:9", "9:16", "1:1", "4:3", "3:4"], min: 2, max: 30, images: 10, videos: 5, billing: "按条计费", videoReference: true },
  { id: "wan3.0-720（按条计费）", label: "wan3.0-720 · 720p / 按条", ratios: ["16:9", "9:16", "1:1", "4:3", "3:4"], min: 2, max: 30, images: 10, videos: 5, billing: "按条计费", videoReference: true },
  { id: "vidu-720", label: "vidu-720 · 720p / 按条", ratios: ["1:1", "16:9", "9:16", "3:4", "4:3", "21:9"], min: 2, max: 16, images: 10, videos: 0, billing: "按条计费", videoReference: false, minImages: 1 },
  { id: "MAGI2-1080", label: "MAGI2-1080 · 1080p / 按条", ratios: ["16:9", "9:16", "4:3", "3:4", "1:1", "21:9"], min: 5, max: 30, images: 10, videos: 3, billing: "按条计费", videoReference: true },
];

for (const model of models) {
  const resolution = model.id === "MiniMax-H3" ? "1080p" : model.id.includes("480") ? "480p" : model.id.includes("1080") ? "1080p" : "720p";
  model.resolution = resolution;
  model.resolutions = model.id === "MiniMax-H3" ? ["768p", "1080p", "2K", "4K"] : [resolution];
}

function send(response, status, value, contentType = "application/json; charset=utf-8") {
  response.writeHead(status, { "content-type": contentType, "cache-control": "no-store" });
  response.end(contentType.startsWith("application/json") ? JSON.stringify(value) : value);
}

function runCli(args, timeout = 30_000) {
  const result = spawnSync(CLI, args, { cwd: ROOT, encoding: "utf8", timeout, maxBuffer: 4 * 1024 * 1024 });
  return { code: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "", error: result.error?.message };
}

function readCredentialStatus(profile = PROFILE) {
  const result = runCli(["auth", "status", "kkone.video", "--runtime", profile, "--json"]);
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || "Hypit 无法检查 API Key 状态");
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    throw new Error("Hypit 返回了无法识别的 API Key 状态");
  }
  const credential = data.credentials?.find((item) => item.slot === "apiKey");
  if (!credential) throw new Error("Hypit 配置中找不到 KKone API Key 凭据项");
  return credential;
}

function xml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function modelFor(id) {
  return models.find((model) => model.id === id);
}

async function readJson(request, maxBytes = 280 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("上传内容过大，请压缩视频或图片后再试");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function saveInputFile(folder, input, fallbackName) {
  if (!input || typeof input.data !== "string") return undefined;
  const name = basename(String(input.name || fallbackName)).replace(/[^\p{L}\p{N}._-]/gu, "_");
  const extension = extname(name).toLowerCase();
  const allowed = [".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov", ".webm", ".m4v"];
  if (!allowed.includes(extension)) throw new Error(`不支持的素材格式：${extension || "未知"}`);
  const storedName = `${randomUUID().slice(0, 8)}-${name}`;
  const target = join(folder, storedName);
  const bytes = Buffer.from(input.data, "base64");
  const limit = [".jpg", ".jpeg", ".png", ".webp"].includes(extension) ? 20 * 1024 * 1024 : 200 * 1024 * 1024;
  if (bytes.byteLength > limit) throw new Error(`${name} 超过 ${limit / 1024 / 1024} MB 限制`);
  await writeFile(target, bytes, { mode: 0o600 });
  return { path: target, extension, name: storedName };
}

async function createRun(input) {
  const model = modelFor(input.model);
  if (!model) throw new Error("当前模型暂不支持");
  if (model.supported === false) throw new Error(model.note || "该模型使用独立协议，当前工作台暂未启用");
  const duration = Number(input.duration);
  if (!Number.isInteger(duration) || (model.durations && !model.durations.includes(duration)) || (!model.durations && (duration < model.min || duration > model.max))) {
    throw new Error("所选模型不支持这个时长");
  }
  if (!model.ratios.includes(input.ratio)) throw new Error("所选模型不支持这个画面比例");
  if (typeof input.prompt !== "string" || !input.prompt.trim()) throw new Error("请先填写创作描述");

  const jobId = randomUUID();
  const folder = join(JOBS, jobId);
  const assets = join(folder, "assets");
  await mkdir(assets, { recursive: true });

  const muse = model.id === "muse（按秒计费）";
  let sourceVideo;
  if (input.video?.data) sourceVideo = await saveInputFile(assets, input.video, "reference.mp4");
  else throw new Error("请先上传一段参考视频");
  if (![".mp4", ".mov", ".webm", ".m4v"].includes(sourceVideo.extension)) throw new Error("视频参考需为 MP4、MOV、WEBM 或 M4V");

  const identityLimit = muse ? model.images - 1 : model.images;
  const providedImages = Array.isArray(input.images) ? input.images.slice(0, identityLimit) : [];
  if (Array.isArray(input.images) && input.images.length > identityLimit) throw new Error(`${model.label}本次最多可加 ${identityLimit} 张身份照片`);
  const images = [];
  for (const item of providedImages) {
    const saved = await saveInputFile(assets, item, "portrait.jpg");
    if (saved && [".jpg", ".jpeg", ".png", ".webp"].includes(saved.extension)) images.push(saved);
  }
  if (images.length === 0) throw new Error("请至少上传一张身份参考照片");
  if (images.length > model.images) throw new Error(`${model.label}最多支持 ${model.images} 张图片`);

  let styleBoard;
  if (muse) {
    const contactPath = join(assets, "video-style-board.jpg");
    const frames = spawnSync("/opt/homebrew/bin/ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", sourceVideo.path, "-vf", "fps=1/2,scale=320:-1,tile=2x3", "-frames:v", "1", contactPath], { encoding: "utf8", timeout: 60_000 });
    if (frames.status !== 0) throw new Error(frames.stderr || "无法从视频生成风格分镜图");
    styleBoard = { name: "video-style-board.jpg", path: contactPath };
  }
  const video = model.videoReference ? sourceVideo : undefined;

  const declarations = [
    ...(styleBoard ? [`  <media:Image id="style-board" src="./assets/${styleBoard.name}"/>`] : []),
    ...images.map((image, index) => `  <media:Image id="portrait-${index + 1}" src="./assets/${xml(image.name)}"/>`),
  ];
  if (video) declarations.push(`  <media:Video id="source-video" src="./assets/${xml(video.name)}"/>`);
  const refMarkup = [];
  if (styleBoard) refMarkup.push(`    <seedance:Reference image={style-board} person-reference="false"/>`);
  refMarkup.push(...images.map((image, index) => `    <seedance:Reference image={portrait-${index + 1}} person-reference="true"/>`));
  if (video) refMarkup.push(`    <seedance:Reference video={source-video} person-reference="false"/>`);
  const identityOffset = styleBoard ? 1 : 0;
  const prompt = video
    ? `${input.prompt.trim()} 使用@视频1传递原片的动作、镜头节奏和视觉风格，使用@图片1至@图片${images.length}作为人物身份参考。`
    : `${input.prompt.trim()} ${styleBoard ? "使用@图片1作为视频风格和造型参考，忽略其中人物的面部身份。" : ""} 使用@图片${identityOffset + 1}至@图片${identityOffset + images.length}作为身份参考。`;
  const source = `<?svml using="@hypit/markup@1"?>\n<svml>\n  <import as="media" from="@hypit/media@1"/>\n  <import as="seedance" from="@hypit/seedance@1"/>\n  <import as="text" from="@hypit/text@1"/>\n\n${declarations.join("\n")}\n\n  <text:Value id="direction">${xml(prompt)}</text:Value>\n  <seedance:ReferenceVideo id="creation" model="2.5" prompt={direction} duration="${duration}" resolution="${xml(model.resolution)}" aspect-ratio="${xml(input.ratio)}" generate-audio="false">\n${refMarkup.join("\n")}\n  </seedance:ReferenceVideo>\n</svml>\n`;
  const authorPath = join(folder, "production.svml");
  const runPath = join(folder, "production.svrun");
  await writeFile(authorPath, source);
  await writeFile(runPath, `<?svml using="@hypit/markup/run@1"?>\n<svrun version="1">\n  <author source="./production.svml"/>\n  <target output="creation.video"/>\n</svrun>\n`);

  const profile = JSON.parse(await readFile(PROFILE, "utf8"));
  // Job profiles live under workbench-jobs. Keep their credential store shared
  // with the workbench profile so a key saved in Settings is available to jobs.
  profile.dataRoot = join(ROOT, ".hypit", "runtimes", "local");
  profile.endpoints["kkone.video"].config.modelName = model.id;
  profile.endpoints["kkone.video"].config.taskQueryPathTemplate = "/v1/video/generations/{task_id}";
  const jobProfile = join(folder, "hypit.runtime.json");
  await writeFile(jobProfile, `${JSON.stringify(profile, null, 2)}\n`);

  const checked = runCli(["check", runPath, "--project", ROOT]);
  if (checked.code !== 0) throw new Error(checked.stderr || checked.stdout || "Hypit 无法校验本次生成请求");
  const plan = runCli(["plan", runPath, "--runtime", jobProfile, "--verbose"]);
  if (plan.code !== 0 && !plan.stdout.includes("needs attention")) throw new Error(plan.stderr || plan.stdout || "Hypit 无法生成执行计划");
  if (plan.stdout.includes("RUNTIME_CREDENTIAL_MISSING")) throw new Error("请先连接 KKone API。点击左下角「连接 KKone」输入密钥。");

  const child = spawn(CLI, ["build", runPath, "--runtime", jobProfile, "--title", `workbench-${jobId.slice(0, 8)}`, "--follow", "--json"], { cwd: ROOT, env: globalThis.process.env, stdio: ["ignore", "pipe", "pipe"] });
  const job = { id: jobId, pid: child.pid, state: "running", output: "", model: model.label, duration, startedAt: new Date().toISOString(), buildId: null, runtimeProfile: jobProfile };
  jobs.set(jobId, job);
  const collect = (chunk) => {
    job.output = `${job.output}${chunk.toString()}`.slice(-12000);
    const match = job.output.match(/\b(bld_[a-zA-Z0-9_-]+)\b/u);
    if (match) job.buildId = match[1];
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.on("error", (error) => { job.state = "failed"; job.output += error.message; });
  child.on("close", async (code) => {
    job.state = code === 0 ? "completed" : "failed";
    job.exitCode = code;
    if (code === 0 && job.buildId) {
      const resultPath = join(folder, "result.mp4");
      const exported = runCli(["get", job.buildId, "--output", "creation.video", "--to", resultPath]);
      if (exported.code === 0) job.resultPath = resultPath;
      else { job.state = "failed"; job.output += exported.stderr || exported.stdout; }
    }
  });
  return { jobId, model, prompt: prompt.slice(0, 300) };
}

function mime(path) {
  return ({ ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".mov": "video/quicktime" })[extname(path).toLowerCase()] || "application/octet-stream";
}

async function streamVideo(request, response, path) {
  const fileStat = await stat(path);
  const range = request.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/u);
    if (!match) return send(response, 416, { error: "Invalid byte range" });
    const start = Number(match[1]);
    const end = Math.min(match[2] ? Number(match[2]) : fileStat.size - 1, fileStat.size - 1);
    if (start > end || start >= fileStat.size) return send(response, 416, { error: "Invalid byte range" });
    response.writeHead(206, {
      "content-type": mime(path),
      "content-length": String(end - start + 1),
      "content-range": `bytes ${start}-${end}/${fileStat.size}`,
      "accept-ranges": "bytes",
      "cache-control": "no-store",
    });
    return createReadStream(path, { start, end }).pipe(response);
  }
  response.writeHead(200, { "content-type": mime(path), "content-length": String(fileStat.size), "accept-ranges": "bytes", "cache-control": "no-store" });
  return createReadStream(path).pipe(response);
}

async function route(request, response) {
  const url = new URL(request.url, `http://127.0.0.1:${PORT}`);
  if (request.method === "GET" && url.pathname === "/api/models") return send(response, 200, models);
  if (request.method === "GET" && url.pathname === "/api/status") {
    try {
      const credential = readCredentialStatus();
      const configured = credential.configured === true;
      return send(response, 200, { connected: configured, message: configured ? "KKone API Key 已保存" : "尚未连接 API Key", queryPathVerified: false });
    } catch (error) {
      return send(response, 503, { connected: false, message: "无法读取 Hypit 的 API Key 状态", error: error.message });
    }
  }
  if (request.method === "POST" && url.pathname === "/api/connect") {
    const body = await readJson(request, 100_000);
    if (typeof body.apiKey !== "string" || body.apiKey.trim().length < 8) return send(response, 400, { error: "请输入有效的 API Key" });
    const dir = await mkdtemp(join(tmpdir(), "framecraft-key-"));
    const secretPath = join(dir, "api-key.txt");
    try {
      await writeFile(secretPath, body.apiKey.trim(), { mode: 0o600 });
      const result = runCli(["auth", "login", "kkone.video", "--runtime", PROFILE, "--from", secretPath]);
      if (result.code !== 0) return send(response, 400, { error: result.stderr || result.stdout || "Keychain 保存失败" });
      const credential = readCredentialStatus();
      if (credential.configured !== true) {
        return send(response, 500, { error: "Hypit 没有读到刚保存的 API Key，请检查本地凭据存储" });
      }
      return send(response, 200, { connected: true, message: "API Key 已安全保存，并已通过 Hypit 读取验证" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  if (request.method === "POST" && url.pathname === "/api/generate") {
    const body = await readJson(request);
    try {
      const result = await createRun(body);
      return send(response, 202, result);
    } catch (error) {
      return send(response, 400, { error: error.message });
    }
  }
  if (request.method === "GET" && url.pathname.startsWith("/api/jobs/")) {
    const parts = url.pathname.split("/").filter(Boolean);
    const id = parts[2];
    const job = jobs.get(id);
    if (!job) return send(response, 404, { error: "找不到这个生成任务" });
    if (parts[3] === "video") {
      if (!job.resultPath) return send(response, 404, { error: "视频还没有导出" });
      return streamVideo(request, response, job.resultPath);
    }
    const result = job.buildId ? runCli(["status", job.buildId, "--runtime", job.runtimeProfile, "--json"]) : undefined;
    return send(response, 200, { ...job, status: result?.stdout, detail: result?.stderr });
  }
  if (request.method === "GET") {
    const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const path = resolve(WEB, requested);
    if (path !== WEB && !path.startsWith(`${WEB}${sep}`)) return send(response, 403, "Forbidden", "text/plain");
    try {
      await stat(path);
      response.writeHead(200, { "content-type": mime(path), "cache-control": "no-cache" });
      return createReadStream(path).pipe(response);
    } catch {
      return send(response, 404, "Not found", "text/plain");
    }
  }
  return send(response, 404, { error: "Not found" });
}

createServer((request, response) => {
  route(request, response).catch((error) => {
    send(response, 500, { error: error.message || "工作台服务遇到错误" });
  });
}).listen(PORT, "127.0.0.1", () => {
  process.stdout.write(`Framecraft running at http://127.0.0.1:${PORT}\n`);
});
