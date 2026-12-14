import { NextRequest, NextResponse } from 'next/server';
import { deleteArchiveTarget } from '@/lib/archive-delete';

async function handleDeleteRequest(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '잘못된 요청 본문' }, { status: 400 });
    }

    const rawPath = typeof body.path === 'string' ? body.path : '';
    const itemId = typeof body.id === 'string' ? body.id : undefined;
    const confirm = body.confirm === true;

    const result = await deleteArchiveTarget({
      rawPath,
      itemId,
      confirm,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(typeof result.code === 'number' ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    console.error('[API /api/archive/delete Error]:', err);
    return NextResponse.json(
      { error: '파일 삭제 처리 오류', details: err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleDeleteRequest(request);
}

export async function DELETE(request: NextRequest) {
  return handleDeleteRequest(request);
}
