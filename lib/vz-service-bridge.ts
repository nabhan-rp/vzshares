/**
 * Server-side VZ Ecosystem Service Binding bridge.
 * Cross-checks live VZ Desk 6-matrix protection permissions via Cloudflare Worker-to-Worker
 * `VZDESK_SERVICE` binding whenever a `.vz*` package or `.vzdesk` shortcut references a `sourceDocId`.
 */

import { getCloudflareBindings } from './cf-env';
import {
  applyRemoteVzPolicyOverlay,
  type VzPackageInspectionResult,
} from './vz-package-guard';

const SAFE_DOC_ID_RE = /^[a-zA-Z0-9._-]{3,128}$/;

/**
 * Fetches live 6-matrix sharing permissions from VZ Desk via `VZDESK_SERVICE` Service Binding
 * (zero-egress internal Worker call) and applies a fail-closed overlay onto the package inspection.
 */
export async function verifyVzPackageWithServiceBinding(
  inspection: VzPackageInspectionResult
): Promise<VzPackageInspectionResult> {
  if (!inspection.isVzFile || !inspection.sourceDocId) {
    return inspection;
  }

  const docId = inspection.sourceDocId.trim();
  if (!SAFE_DOC_ID_RE.test(docId)) {
    return inspection;
  }

  const { VZDESK_SERVICE } = getCloudflareBindings();
  if (!VZDESK_SERVICE) {
    return inspection;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const rpcSecret = process.env.INTERNAL_RPC_SECRET;
    if (rpcSecret) {
      headers['X-VZ-Internal-Secret'] = rpcSecret;
    }

    const baseUrl = (process.env.VZDESK_BASE_URL || 'https://desk.vz.gay').replace(/\/+$/, '');
    const res = await VZDESK_SERVICE.fetch(
      `${baseUrl}/api/compat/policy?docId=${encodeURIComponent(docId)}`,
      {
        method: 'GET',
        headers,
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      return inspection;
    }

    const data = (await res.json()) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') {
      return inspection;
    }

    return applyRemoteVzPolicyOverlay(inspection, data);
  } catch {
    // Non-fatal fallback to embedded `.vz*` manifest/content verification
    return inspection;
  } finally {
    clearTimeout(timer);
  }
}
