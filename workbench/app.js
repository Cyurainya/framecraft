const state = {
  video: null,
  videoUrl: null,
  images: [],
  imageUrls: [],
  connected: false,
  currentJob: null,
  models: [],
};

const $ = (selector) => document.querySelector(selector);
const videoInput = $("#videoInput");
const imageInput = $("#imageInput");
const extraImages = $("#extraImages");
const video = $("#previewVideo");
const assetVideo = $("#assetVideo");
const previewFrame = $("#previewFrame");
const promptInput = $("#promptInput");

function toast(message) {
  const target = $("#toast");
  target.textContent = message;
  target.classList.add("visible");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => target.classList.remove("visible"), 2800);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "00:00";
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const rest = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${rest}`;
}

function updatePromptCount() {
  $("#wordCount").textContent = `${promptInput.value.length} 字`;
}

function setVideo(file) {
  if (!file) return;
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  state.video = file;
  state.videoUrl = URL.createObjectURL(file);
  video.src = state.videoUrl;
  assetVideo.src = state.videoUrl;
  previewFrame.classList.add("has-video");
  $("#previewEmpty").hidden = true;
  $("#videoName").textContent = file.name;
  $("#timelineVideoName").textContent = file.name;
  $("#videoInfo").textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB · 本地参考`;
  $("#assetCount").textContent = String(state.images.length + 1);
  video.addEventListener("loadedmetadata", () => {
    $("#durationLabel").textContent = formatTime(video.duration);
    $("#videoDuration").textContent = formatTime(video.duration);
  }, { once: true });
  if (!file.__default) toast("已添加视频参考");
}

function renderImages() {
  const grid = $("#portraitGrid");
  state.imageUrls.forEach((url) => URL.revokeObjectURL(url));
  state.imageUrls = [];
  grid.querySelectorAll(".uploaded-portrait").forEach((item) => item.remove());
  grid.querySelectorAll(".default-portrait").forEach((item) => { item.hidden = state.images.length > 0; });
  state.images.forEach((file, index) => {
    const tile = document.createElement("div");
    tile.className = "portrait-tile uploaded-portrait";
    const image = document.createElement("img");
    const imageUrl = URL.createObjectURL(file);
    state.imageUrls.push(imageUrl);
    image.src = imageUrl;
    image.alt = `上传的身份参考 ${index + 1}`;
    const label = document.createElement("span");
    label.textContent = `身份参考 ${index + 1}`;
    const remove = document.createElement("button");
    remove.className = "remove-portrait";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `移除身份参考 ${index + 1}`);
    remove.addEventListener("click", () => {
      state.images.splice(index, 1);
      renderImages();
    });
    tile.append(image, label, remove);
    grid.insertBefore(tile, grid.querySelector(".add-tile"));
  });
  $("#imageCount").textContent = String(state.images.length).padStart(2, "0");
  $("#assetCount").textContent = String(state.images.length + (state.video ? 1 : 0));
}

function addImages(files) {
  const added = [...files].filter((file) => file.type.startsWith("image/") && file.size <= 20 * 1024 * 1024);
  const model = selectedModel();
  const limit = model ? model.images - (model.id === "muse（按秒计费）" ? 1 : 0) : 30;
  const available = Math.max(0, limit - state.images.length);
  state.images = [...state.images, ...added.slice(0, available)];
  renderImages();
  if (state.images.length > 0 && added.length && available > 0) toast(`已添加 ${Math.min(added.length, available)} 张身份参考`);
  else if (added.length && available === 0) toast(`当前模型最多添加 ${limit} 张身份照片`);
  else if (files.length) toast("图片需为支持的格式且不超过 20 MB");
  imageInput.value = "";
  extraImages.value = "";
}

function selectedModel() {
  return state.models.find((model) => model.id === $("#modelSelect").value);
}

function updateModelFields() {
  const model = selectedModel();
  if (!model) return;
  const ratio = $("#ratioSelect");
  [...ratio.options].forEach((option) => { option.disabled = !model.ratios.includes(option.value); });
  if (!model.ratios.includes(ratio.value)) ratio.value = model.ratios[0];
  const duration = $("#durationSelect");
  [...duration.options].forEach((option) => {
    const value = Number(option.value);
    option.hidden = model.durations ? !model.durations.includes(value) : value < model.min || value > model.max;
  });
  if (model.durations && !model.durations.includes(Number(duration.value))) duration.value = String(model.durations[0]);
  if (!model.durations && (Number(duration.value) < model.min || Number(duration.value) > model.max)) duration.value = String(model.min);
  const isMuse = model.id.startsWith("muse");
  const resolution = $("#resolutionSelect");
  [...resolution.options].forEach((option) => { option.hidden = !model.resolutions.includes(option.value); });
  resolution.value = model.resolution;
  const modelOption = [...$("#modelSelect").options].find((option) => option.value === model.id);
  if (modelOption) modelOption.disabled = model.supported === false;
  const videoLimit = model.videos || 0;
  const imageLimit = model.images || 0;
  $("#modelCapability").innerHTML = `<span class="capability-dot"></span><span>${model.resolution} · ${model.minImages ? `至少 ${model.minImages} 张图 · ` : ""}最多 ${imageLimit} 张图 / ${videoLimit} 段视频 · ${model.durations ? model.durations.join(" / ") : `${model.min}–${model.max}`} 秒</span>`;
  $("#modelNotice").innerHTML = `<span>ⓘ</span><p>${model.note || (isMuse && !model.videoReference ? "该模型不接收视频参考，工作台会从上传视频提取风格分镜图。" : "原视频会作为动作与镜头参考，身份照片作为人物参考。")}</p>`;
  $("#costEstimate").textContent = model.billing;
  $(".canvas-label b").textContent = ratio.value;
  $("#generateButton").disabled = model.supported === false;
}

function payload() {
  const model = selectedModel();
  return {
    model: model.id,
    ratio: $("#ratioSelect").value,
    duration: Number($("#durationSelect").value),
    resolution: $("#resolutionSelect").value,
    prompt: promptInput.value,
    video: state.video ? { name: state.video.name, data: state.video.__base64 } : undefined,
    images: state.images.map((file) => ({ name: file.name, data: file.__base64 })),
  };
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { file.__base64 = String(reader.result).split(",")[1]; resolve(file); };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function sendJson(url, body) {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "请求失败");
  return result;
}

async function checkConnection() {
  try {
    const response = await fetch("/api/status");
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || result.message || "无法读取 API Key 状态");
    state.connected = result.connected;
    $("#connectionDot").classList.toggle("connected", state.connected);
    $("#connectionLabel").textContent = state.connected ? "KKone Key 已保存" : "API 尚未连接";
    $("#generationStatus").textContent = state.connected ? "API Key 已保存，可提交 Hypit 生成任务" : "连接 KKone API 后即可生成";
  } catch (error) {
    $("#connectionLabel").textContent = error.message;
  }
}

async function connectKey() {
  const key = $("#apiKeyInput").value.trim();
  const feedback = $("#dialogFeedback");
  if (!key) { feedback.textContent = "请输入 API Key"; return; }
  feedback.textContent = "正在安全保存并验证 Hypit 凭据…";
  try {
    const result = await sendJson("/api/connect", { apiKey: key });
    feedback.textContent = result.message;
    state.connected = true;
    $("#connectionDot").classList.add("connected");
    $("#connectionLabel").textContent = "KKone Key 已保存";
    $("#apiKeyInput").value = "";
    window.setTimeout(() => $("#settingsDialog").close(), 700);
  } catch (error) { feedback.textContent = error.message; }
}

async function generate() {
  const button = $("#generateButton");
  if (!state.connected) { toast("请先连接 KKone API"); $("#settingsDialog").showModal(); return; }
  button.disabled = true;
  $("#generationStatus").textContent = "正在准备 Hypit 生成任务…";
  try {
    if (state.video && !state.video.__base64) await readFile(state.video);
    for (const image of state.images) if (!image.__base64) await readFile(image);
    const result = await sendJson("/api/generate", payload());
    state.currentJob = result.jobId;
    $("#generationStatus").textContent = `任务 ${result.jobId.slice(0, 8)} 已提交，Hypit 正在执行`;
    toast("生成任务已提交");
    pollJob();
  } catch (error) {
    $("#generationStatus").textContent = error.message;
    toast(error.message);
  } finally { button.disabled = false; }
}

async function pollJob() {
  if (!state.currentJob) return;
  try {
    const response = await fetch(`/api/jobs/${state.currentJob}`);
    const job = await response.json();
  if (job.state === "running") {
      $("#generationStatus").textContent = job.buildId ? `Hypit 任务 ${job.buildId} 运行中…` : "Hypit 正在提交到模型…";
      window.setTimeout(pollJob, 5000);
    } else if (job.state === "completed") {
      $("#generationStatus").textContent = "生成完成，可预览并下载视频";
      video.src = `/api/jobs/${state.currentJob}/video`;
      previewFrame.classList.add("has-video");
      $("#exportButton").textContent = "下载成片";
      toast("视频生成完成");
    } else {
      $("#generationStatus").textContent = "生成失败，请检查本地 Hypit 任务日志";
      toast("生成任务失败");
    }
  } catch { window.setTimeout(pollJob, 5000); }
}

async function loadModels() {
  const response = await fetch("/api/models");
  state.models = await response.json();
  const select = $("#modelSelect");
  select.innerHTML = state.models.map((model) => `<option value="${model.id.replaceAll('"', '&quot;')}" ${model.supported === false ? "disabled" : ""}>${model.label}${model.supported === false ? " · 暂未接入" : ""}</option>`).join("");
  select.value = state.models.find((model) => model.id === "muse（按秒计费）")?.id || state.models.find((model) => model.supported !== false)?.id;
  updateModelFields();
}

$("#videoInput").addEventListener("change", (event) => setVideo(event.target.files[0]));
$("#chooseVideo").addEventListener("click", () => videoInput.click());
$("#addAssets").addEventListener("click", () => extraImages.click());
$("#imageInput").addEventListener("change", (event) => addImages(event.target.files));
$("#extraImages").addEventListener("change", (event) => addImages(event.target.files));
$("#modelSelect").addEventListener("change", updateModelFields);
$("#ratioSelect").addEventListener("change", updateModelFields);
$("#durationSelect").addEventListener("change", updateModelFields);
$("#resolutionSelect").addEventListener("change", updateModelFields);
promptInput.addEventListener("input", updatePromptCount);
$("#rewritePrompt").addEventListener("click", () => { promptInput.value = `${promptInput.value.trim()} 保持人物身份稳定，动作自然，画面结构简洁，转场服务于节奏。`; updatePromptCount(); toast("已补充一版更明确的生成描述"); });
$("#generateButton").addEventListener("click", generate);
$("#openSettings").addEventListener("click", () => $("#settingsDialog").showModal());
$("#cancelSettings").addEventListener("click", () => $("#settingsDialog").close());
$("#saveKey").addEventListener("click", connectKey);
$("#toggleKey").addEventListener("click", () => { const input = $("#apiKeyInput"); input.type = input.type === "password" ? "text" : "password"; $("#toggleKey").textContent = input.type === "password" ? "显示" : "隐藏"; });
$("#newProject").addEventListener("click", () => { promptInput.value = ""; state.currentJob = null; updatePromptCount(); toast("已创建新的工作区草稿"); });
$("#exportButton").addEventListener("click", () => {
  if (state.currentJob && $("#exportButton").textContent === "下载成片") {
    const anchor = document.createElement("a");
    anchor.href = `/api/jobs/${state.currentJob}/video`;
    anchor.download = "framecraft-video.mp4";
    anchor.click();
    return;
  }
  const project = { title: "青绿时装复刻", model: $("#modelSelect").value, ratio: $("#ratioSelect").value, duration: $("#durationSelect").value, prompt: promptInput.value };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
  link.download = "framecraft-project.json";
  link.click();
});
document.addEventListener("keydown", (event) => { if ((event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); generate(); } });

updatePromptCount();
loadModels().catch(() => toast("模型列表加载失败"));
checkConnection();
