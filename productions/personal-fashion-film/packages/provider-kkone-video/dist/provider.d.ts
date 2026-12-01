import type { CredentialRef } from "@hypit/hypit/endpoint";
import type { GenerationWireMapping } from "@hypit/generation";
export declare const providerModule: {
    readonly name: "@local/provider-kkone-video";
    readonly version: "1";
};
export declare const capability: {
    readonly module: {
        readonly name: "@hypit/seedance";
        readonly version: "1";
    };
    readonly name: "seedance-2.5";
};
export declare const mapping: GenerationWireMapping;
export declare function createProvider(options: {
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
}): import("@hypit/hypit/endpoint").EndpointInstance;
