import { NextRequest, NextResponse } from 'next/server';
import {
  inspectVzUploadBuffer,
  MAX_VZ_CLIENT_INSPECT_BYTES,
  type VzPackageInspectionResult,
} from '@/lib/vz-package-guard';
import { verifyVzPackageWithServiceBinding } from '@/lib/vz-service-bridge';
import { authenticateBearerToken } from '@/lib/account-vault';
import { isSameOriginMutation } from '@/lib/vz-accounts';

export async function POST(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  // Mode 1: Multipart `.vz*` file inspection + live VZ Desk policy cross-check
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size <= 0) {
      return NextResponse.json({ error: 'Berkas .vz* wajib disertakan.' }, { status: 400 });
    }
    if (file.size > MAX_VZ_CLIENT_INSPECT_BYTES) {
      return NextResponse.json({ error: 'Ukuran berkas melebihi batas pemeriksaan cepat.' }, { status: 413 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const localInspection = await inspectVzUploadBuffer(bytes, file.name);
    const verified = await verifyVzPackageWithServiceBinding(localInspection);

    return NextResponse.json({ inspection: verified });
  }

  // Mode 2: Live policy verification for an already client-parsed `.vz*` inspection payload
  let body: { inspection?: VzPackageInspectionResult };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  if (!body.inspection || typeof body.inspection !== 'object') {
    return NextResponse.json({ error: 'Data inspeksi .vz* diperlukan.' }, { status: 400 });
  }

  const verified = await verifyVzPackageWithServiceBinding(body.inspection);
  return NextResponse.json({ inspection: verified });
}
