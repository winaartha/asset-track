/**
 * AUTO-GENERATED FILE - DO NOT EDIT.
 *
 * Source: FastAPI OpenAPI schema (`GET /openapi.json`, `apps/api`).
 * Regenerate with: npm run generate:api-client
 */

export interface paths {
    "/api/v1/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Health
         * @description Return readiness of core components.
         */
        get: operations["health_api_v1_health_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /**
         * HealthComponents
         * @description Per-component readiness flags.
         */
        HealthComponents: {
            /**
             * Database
             * @enum {string}
             */
            database: "ok" | "down";
            /**
             * Storage
             * @enum {string}
             */
            storage: "ok" | "down";
        };
        /**
         * HealthResponse
         * @description Readiness payload returned by `GET /api/v1/health`.
         */
        HealthResponse: {
            /**
             * Status
             * @enum {string}
             */
            status: "ok" | "degraded";
            /** Environment */
            environment: string;
            /** Version */
            version: string;
            components: components["schemas"]["HealthComponents"];
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    health_api_v1_health_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
            /** @description Service Unavailable */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
        };
    };
}

