import { NextRequest, NextResponse } from 'next/server';
import { spawn, execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ARCHIVE_ROOT,
  DESKTOP_ROOT,
  ALLOWED_ROOTS,
  resolveAndValidatePath,
} from '@/lib/archive-path';

export { ARCHIVE_ROOT, DESKTOP_ROOT, ALLOWED_ROOTS, resolveAndValidatePath };

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const mode: 'file' | 'folder' | 'reindex' = body.mode || 'file';

    if (mode === 'reindex') {
      const scriptPath = path.join(process.cwd(), 'scripts', 'organize_and_index_archive.py');
      await new Promise<void>((resolve, reject) => {
        execFile('python', [scriptPath, '--index'], { timeout: 120000 }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
      return NextResponse.json({ ok: true, mode: 'reindex' });
    }

    const rawPath = body.path || '';
    const validation = resolveAndValidatePath(rawPath);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: validation.status });
    }

    const { fullPath } = validation;

    if (!fs.existsSync(fullPath)) {
      return NextResponse.json(
        { error: 'Target file does not exist', path: fullPath },
        { status: 404 }
      );
    }

    const isDir = fs.statSync(fullPath).isDirectory();

    if (mode === 'folder') {
      const targetArg = isDir ? fullPath : `/select,${fullPath}`;
      const child = spawn('explorer.exe', [targetArg], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } else {
      const child = spawn('explorer.exe', [fullPath], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    }

    return NextResponse.json({ ok: true, mode, fullPath });
  } catch (err: any) {
    return NextResponse.json(
      { error: 'Failed to execute archive action', details: err?.message || String(err) },
      { status: 500 }
    );
  }
}
