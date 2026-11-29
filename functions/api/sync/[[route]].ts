import { handleSyncRequest, type RelayStore } from '../../_shared/syncRelay.ts'

/**
 * Cloudflare Pages Function: `/api/sync/:channelId` (GET / PUT / DELETE).
 * Needs the KV binding `KOSH_SYNC_KV` (see wrangler.toml). The relay is blind: it stores opaque envelopes only.
 */
interface Env {
  KOSH_SYNC_KV?: RelayStore
}

export const onRequest = async (context: { request: Request; env: Env }): Promise<Response> => {
  if (!context.env.KOSH_SYNC_KV) {
    // No in-memory fallback in production: an isolate-local Map would silently lose mailboxes.
    return new Response(JSON.stringify({ error: 'relay_unconfigured' }), {
      status: 503,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })
  }
  return handleSyncRequest(context.request, context.env.KOSH_SYNC_KV)
}
