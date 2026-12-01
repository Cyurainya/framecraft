import { createRuntimeEndpointAdapterFacet, runtimeConfigCredentialRef, runtimeConfigExact, runtimeConfigObject, runtimeConfigPositiveInteger, runtimeConfigString, } from "@hypit/runtime-local/extension";
import { createProvider, providerModule } from "./provider.js";
export default {
    format: "hypit.package@1",
    facets: [createRuntimeEndpointAdapterFacet({
            use: providerModule.name,
            activate(context) {
                const config = runtimeConfigObject(context.config, "kkone video");
                runtimeConfigExact(config, ["apiBaseUrl", "uploadBaseUrl", "taskQueryPathTemplate", "modelName", "apiKey", "concurrency", "pollIntervalMs"], "kkone video");
                const apiBaseUrl = runtimeConfigString(config.apiBaseUrl, "kkone apiBaseUrl");
                const uploadBaseUrl = runtimeConfigString(config.uploadBaseUrl, "kkone uploadBaseUrl");
                const taskQueryPathTemplate = runtimeConfigString(config.taskQueryPathTemplate, "kkone taskQueryPathTemplate");
                const modelName = runtimeConfigString(config.modelName, "kkone modelName");
                const apiKey = runtimeConfigCredentialRef(config.apiKey, "kkone apiKey");
                if (!apiBaseUrl || !uploadBaseUrl || !taskQueryPathTemplate || !modelName || !apiKey || !context.pool) {
                    throw new Error("kkone video requires API URLs, model, a task query path, an API key reference and a pool");
                }
                return {
                    endpoint: createProvider({
                        instance: context.instance,
                        pool: context.pool,
                        apiBaseUrl,
                        uploadBaseUrl,
                        taskQueryPathTemplate,
                        modelName,
                        apiKey,
                        concurrency: runtimeConfigPositiveInteger(config.concurrency, "concurrency") ?? 1,
                        pollIntervalMs: runtimeConfigPositiveInteger(config.pollIntervalMs, "pollIntervalMs") ?? 5_000,
                    }),
                };
            },
        })],
};
