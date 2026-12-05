// OpenNext adapter config for Cloudflare Workers.
// Pages here render per request (force-dynamic), so no incremental-cache
// bucket is configured — one less resource to create.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
