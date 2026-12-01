import { canonicalize, defineEndpoint, wakeAfter } from "@hypit/hypit/endpoint";
import type { AsyncEndpoint, CredentialRef, EndpointRequest } from "@hypit/hypit/endpoint";
import type { BlobRef } from "@hypit/hypit/protocol";
import {
  compileWireRequest,
  generationTypes,
  mappingSupportsRequest,
  sealGeneratedVideoSet,
} from "@hypit/generation";
import type { GenerationRequest, GenerationWireMapping } from "@hypit/generation";

export const providerModule = { name: "@local/provider-kkone-video", version: "1" } as const;
export const capability = {
  module: { name: "@hypit/seedance", version: "1" },
  name: "seedance-2.5",
} as const;

export const mapping: GenerationWireMapping = {
  capability,
  result: "video",
  routes: [{ model: "video-v3" }],
  fields: {
    prompt: { as: "value", field: "prompt" },
    duration: { as: "value", field: "duration" },
    resolution: { as: "value", field: "resolution", whenAbsent: "720p" },
    aspectRatio: { as: "value", field: "ratio" },
    referenceImage: { as: "urlArray", field: "images", resourceFields: ["personReference"] },
    referenceVideo: { as: "urlArray", field: "videos", resourceFields: ["personReference"] },
    referenceAudio: { as: "urlArray", field: "audios" },
    generateAudio: { as: "value", field: "generate_audio" },
    webSearch: { as: "value", field: "web_search" },
  },
};

const SUPPORTED_RATIOS = new Set(["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"]);
const POLL_INTERVAL_MS = 5_000;
const MODEL_LIMITS: Readonly<Record<string, { minimum: number; maximum: number; images: number; videos: number; audios: number; total: number; resolutions: readonly string[] }>> = {
  "muse（按秒计费）": { minimum: 10, maximum: 40, images: 4, videos: 0, audios: 0, total: 4, resolutions: ["720p"] },
  "muse（按条计费）": { minimum: 10, maximum: 10, images: 10, videos: 10, audios: 10, total: 10, resolutions: ["720p"] },
  "video-v2": { minimum: 4, maximum: 15, images: 9, videos: 3, audios: 3, total: 15, resolutions: ["720p"] },
  "video-v2-特价版": { minimum: 2, maximum: 15, images: 9, videos: 3, audios: 3, total: 15, resolutions: ["720p"] },
  "video-v2-fast": { minimum: 4, maximum: 15, images: 9, videos: 3, audios: 3, total: 15, resolutions: ["720p"] },
  "video-v3": { minimum: 5, maximum: 30, images: 30, videos: 10, audios: 10, total: 50, resolutions: ["720p"] },
  "video-v3-480p": { minimum: 5, maximum: 30, images: 30, videos: 10, audios: 10, total: 50, resolutions: ["480p"] },
  "video-v3-720P（按条计费）": { minimum: 5, maximum: 30, images: 30, videos: 10, audios: 10, total: 30, resolutions: ["720p"] },
  "video-v3-特价版": { minimum: 4, maximum: 30, images: 9, videos: 3, audios: 3, total: 15, resolutions: ["720p"] },
  "wan-3-480": { minimum: 5, maximum: 30, images: 10, videos: 5, audios: 5, total: 20, resolutions: ["480p"] },
  "wan3-720": { minimum: 5, maximum: 30, images: 10, videos: 5, audios: 5, total: 20, resolutions: ["720p"] },
  "wan3.0-480（按条计费）": { minimum: 2, maximum: 30, images: 10, videos: 5, audios: 5, total: 20, resolutions: ["480p"] },
  "wan3.0-720（按条计费）": { minimum: 2, maximum: 30, images: 10, videos: 5, audios: 5, total: 20, resolutions: ["720p"] },
  "vidu-720": { minimum: 2, maximum: 16, images: 10, videos: 0, audios: 3, total: 13, resolutions: ["720p"] },
  "MAGI2-1080": { minimum: 5, maximum: 30, images: 10, videos: 3, audios: 3, total: 16, resolutions: ["1080p"] },
};

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as JsonObject;
}

function responseObject(value: unknown): JsonObject {
  const root = object(value);
  if (root === undefined) throw new Error("kkone returned a non-object response");
  return object(root.data) ?? root;
}

function nonemptyText(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) throw new Error(`kkone response is missing ${label}`);
  return value;
}

function apiKey(credentials: Readonly<Record<string, { secret: string }>>): string {
  return nonemptyText(credentials.apiKey?.secret, "API key");
}

function validateHttpsBase(value: string, label: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(`${label} must use HTTPS`);
  return url.href.replace(/\/$/u, "");
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function support(request: EndpointRequest, modelName: string) {
  const authored = request.constraints as unknown as GenerationRequest;
  const ports = authored.ports;
  const duration = ports.duration?.[0];
  const limits = MODEL_LIMITS[modelName];
  if (!limits) return { status: "unsupported" as const, reason: `kkone model ${modelName} is not supported by this Provider` };
  const museSeconds = modelName === "muse（按秒计费）";
  const validMuseDuration = !museSeconds || (typeof duration === "number" && [10, 20, 30, 40].includes(duration));
  if (typeof duration !== "number" || duration < limits.minimum || duration > limits.maximum || !Number.isInteger(duration) || !validMuseDuration) {
    return { status: "unsupported" as const, reason: museSeconds
      ? "kkone Muse accepts only 10, 20, 30, or 40 second outputs"
      : `kkone ${modelName} does not support the requested duration` };
  }

  const resolution = ports.resolution?.[0];
  if (resolution !== undefined && !limits.resolutions.includes(String(resolution).toLowerCase())) {
    return { status: "unsupported" as const, reason: `kkone ${modelName} does not support the requested resolution` };
  }

  const ratio = ports.aspectRatio?.[0];
  if (ratio !== undefined && (typeof ratio !== "string" || !SUPPORTED_RATIOS.has(ratio))) {
    return { status: "unsupported" as const, reason: `kkone ${modelName} does not support the requested aspect ratio` };
  }

  const imageCount = ports.referenceImage?.length ?? 0;
  const videoCount = ports.referenceVideo?.length ?? 0;
  const audioCount = ports.referenceAudio?.length ?? 0;
  if (imageCount > limits.images || videoCount > limits.videos || audioCount > limits.audios || imageCount + videoCount + audioCount > limits.total) {
    return { status: "unsupported" as const, reason: `kkone ${modelName} reference limits are ${limits.images} images, ${limits.videos} videos and ${limits.audios} audio tracks` };
  }
  if (modelName === "vidu-720" && imageCount < 1) {
    return { status: "unsupported" as const, reason: "kkone vidu-720 requires at least one reference image" };
  }
  const videoReferences = (ports.referenceVideo ?? []) as unknown[];
  const referenceSeconds = videoReferences.reduce<number>((sum, item) => {
    const durationValue = object(object(item)?.fields)?.duration;
    return sum + (typeof durationValue === "number" ? durationValue : 0);
  }, 0);
  if (modelName === "video-v3-720P（按条计费）" && referenceSeconds > 15) {
    return { status: "unsupported" as const, reason: "kkone video-v3 720P billing model allows up to 15 seconds of reference video" };
  }
  if (ports.generateAudio?.some((value) => value === true) || ports.webSearch?.some((value) => value === true)) {
    return { status: "unsupported" as const, reason: `kkone ${modelName} does not document generated audio or web search` };
  }

  if (!mappingSupportsRequest(mapping, request.constraints)) {
    return { status: "unsupported" as const, reason: `kkone ${modelName} does not support one of the requested inputs` };
  }
  return { status: "supported" as const };
}

function resultUrl(task: JsonObject): string {
  const metadata = object(task.metadata);
  const videos = Array.isArray(task.videos) ? object(task.videos[0]) : undefined;
  const candidate = task.result_url ?? task.video_url ?? task.url ?? metadata?.url ?? videos?.url;
  return nonemptyText(candidate, "video result URL");
}

function errorMessage(value: unknown): string | undefined {
  const error = object(value);
  if (error === undefined) return undefined;
  const nestedError = object(error.error);
  const message = error.message ?? nestedError?.message;
  return typeof message === "string" ? message.replace(/https?:\/\/\S+/giu, "[redacted URL]") : undefined;
}

export function createProvider(options: {
  instance: string;
  pool: string;
  apiBaseUrl: string;
  uploadBaseUrl: string;
  taskQueryPathTemplate: string;
  modelName: string;
  apiKey: CredentialRef;
  concurrency?: number;
  pollIntervalMs?: number;
  fetch?: typeof globalThis.fetch;
}) {
  const apiBase = validateHttpsBase(options.apiBaseUrl, "API base URL");
  const uploadBase = validateHttpsBase(options.uploadBaseUrl, "Upload base URL");
  const queryTemplate = options.taskQueryPathTemplate;
  const modelMapping = { ...mapping, routes: [{ model: options.modelName }] };
  const fetcher = options.fetch ?? globalThis.fetch;
  const interval = options.pollIntervalMs ?? POLL_INTERVAL_MS;

  async function json(path: string, secret: string, init: RequestInit = {}): Promise<JsonObject> {
    const response = await fetcher(`${apiBase}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${secret}`, accept: "application/json" },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      const body = object(await response.json().catch(() => undefined));
      const message = errorMessage(body?.error);
      throw new Error(`kkone ${init.method ?? "GET"} ${path} returned HTTP ${response.status}`
        + (message === undefined ? "" : `: ${message}`));
    }
    return responseObject(await response.json());
  }

  async function upload(
    artifact: BlobRef,
    context: Parameters<AsyncEndpoint["start"]>[0],
  ): Promise<string> {
    const bytes = await context.resources.get(artifact.resource);
    if (bytes === undefined) throw new Error("Reference media is unavailable");
    const form = new FormData();
    form.append("files", new Blob([new Uint8Array(bytes)], { type: artifact.mediaType }), "reference");
    const response = await fetcher(`${uploadBase}/api/uploads`, {
      method: "POST",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${apiKey(context.credentials)}`,
      },
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      const body = object(await response.json().catch(() => undefined));
      const message = errorMessage(body);
      throw new Error(`kkone POST /api/uploads returned HTTP ${response.status}`
        + (message === undefined ? "" : `: ${message}`));
    }
    const body = responseObject(await response.json());
    const files = Array.isArray(body.files) ? body.files : [];
    const firstFile = object(files[0]);
    return nonemptyText(firstFile?.url, "uploaded reference URL");
  }

  const endpoint: AsyncEndpoint = {
    async start(context) {
      const supported = support(context.need, options.modelName);
      if (supported.status === "unsupported") throw new Error(supported.reason);
      const secret = apiKey(context.credentials);
      const authored = context.need.constraints as unknown as GenerationRequest;
      const wire = await compileWireRequest(modelMapping, authored, (artifact) => upload(artifact, context));
      const input = object(wire.input);
      if (input === undefined) throw new Error("Hypit produced an invalid kkone video request");

      const images = stringArray(input.images);
      const videos = stringArray(input.videos);
      const audios = stringArray(input.audios);
      const direction = String(input.prompt ?? "");

      await context.reportProgress?.({ phase: `Submitting ${options.modelName} request to kkone` });
      const task = await json("/v1/video/generations", secret, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: wire.model,
          prompt: direction,
          duration: input.duration,
          ratio: input.ratio,
          resolution: input.resolution,
          ...(images.length === 0 ? {} : { images }),
          ...(videos.length === 0 ? {} : { videos }),
          ...(audios.length === 0 ? {} : { audios }),
          watermark: false,
        }),
      });
      const id = nonemptyText(task.task_id ?? task.id, "task ID");
      const handle = { id };
      const receipt = { id };
      await context.checkpoint?.({ handle, receipt });
      return { ...wakeAfter(handle, interval), receipt };
    },

    async poll(context) {
      const id = nonemptyText(object(context.handle)?.id, "task ID");
      const taskPath = queryTemplate.replace("{task_id}", encodeURIComponent(id));
      const task = await json(taskPath, apiKey(context.credentials));
      const status = String(task.status ?? "").toLowerCase();
      if (["queued", "pending", "running", "processing"].includes(status)) {
        return wakeAfter({ id }, interval, Date.now(), {
          phase: status,
          ...(typeof task.progress === "number" ? { completed: task.progress, total: 100, unit: "percent" } : {}),
        });
      }
      if (["failed", "error", "cancelled"].includes(status)) {
        const message = errorMessage(task.error);
        return {
          status: "failed",
          receipt: { id },
          failure: {
            code: "KKONE_VIDEO_FAILED",
            message: `kkone video task ${id} failed${message === undefined ? "" : `: ${message}`}`,
          },
        };
      }
      if (!["success", "succeeded", "completed"].includes(status)) {
        throw new Error(`kkone returned an unknown video task state for ${id}`);
      }
      const url = resultUrl(task);
      return { status: "ready", handle: { id, url } };
    },

    async collect(context) {
      const url = nonemptyText(object(context.handle)?.url, "video result URL");
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "https:") throw new Error("kkone video result URL must use HTTPS");
      await context.reportProgress?.({ phase: "Downloading generated video from kkone" });
      const response = await fetcher(parsedUrl.href, { signal: AbortSignal.timeout(600_000) });
      if (!response.ok) throw new Error(`kkone video download returned HTTP ${response.status}`);
      const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim();
      if (mediaType !== undefined && !mediaType.startsWith("video/")) {
        throw new Error("kkone returned a non-video result");
      }
      const artifact = await context.resources.put(new Uint8Array(await response.arrayBuffer()), mediaType ?? "video/mp4");
      return {
        status: "completed",
        result: { value: {
          kind: "inline",
          value: canonicalize(sealGeneratedVideoSet({ videos: [artifact] })),
        } },
      };
    },
  };

  return defineEndpoint({
    instance: options.instance,
    pool: options.pool,
    credentials: { apiKey: options.apiKey },
    credentialInputs: { apiKey: { label: "kkone API key" } },
    defaultConcurrency: options.concurrency ?? 1,
    actionLimits: { submit: { concurrency: 1 }, poll: { concurrency: 4 }, collect: { concurrency: 2 } },
    pricing: { kind: "page", url: "https://docs.kkone.vip/docs.html#model-video" },
    capabilities: [{
      capability,
      returns: generationTypes.videoSet,
      lifecycle: "asynchronous",
      supports: (request) => support(request, options.modelName),
      endpoint,
    }],
  });
}
