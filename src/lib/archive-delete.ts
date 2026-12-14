import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_ROOTS,
  ARCHIVE_ROOT,
  resolveAndValidatePath,
} from '@/lib/archive-path';
import { ArchiveFacets, ArchiveItem } from '@/types/archive';

const winPath = path.win32;
const DEFAULT_INDEX_FILE_PATH = path.join(process.cwd(), 'data', 'ARCHIVE_INDEX.json');

export interface ArchiveIndexDocument {
  generatedAt: string;
  archiveRoot: string;
  totalIndexed: number;
  facets: ArchiveFacets;
  items: ArchiveItem[];
}

export interface RecycleBinResult {
  code: number;
  message?: string;
}

export type MoveToRecycleBinFn = (fullPath: string) => Promise<RecycleBinResult>;

export interface DeleteArchiveTargetOptions {
  rawPath: string;
  itemId?: string;
  confirm?: boolean;
  indexFilePath?: string;
  allowedRoots?: string[];
  archiveRoot?: string;
  moveToRecycleBin?: MoveToRecycleBinFn;
}

export type DeleteArchiveTargetResponse =
  | {
      ok: true;
      status: 200;
      id: string | null;
      relPath: string;
      fullPath: string;
      diskDeleted: boolean;
      alreadyMissingOnDisk: boolean;
      indexRemovedCount: number;
      totalIndexed: number;
      mode: 'recycle_bin' | 'index_cleanup';
    }
  | {
      ok: false;
      status: number;
      error: string;
      code?: number;
    };

/**
 * Silent, zero-hang Win32 SHFileOperationW script that moves a single file to the
 * Windows Recycle Bin via FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI.
 * Target path is passed via VITAL_DELETE_TARGET environment variable (UTF-16 verbatim)
 * so filenames containing quotes, $, %, &, parentheses, or Korean/Unicode are never interpreted.
 */
const RECYCLE_BIN_PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
$target = $env:VITAL_DELETE_TARGET
if (-not $target -or -not (Test-Path -LiteralPath $target -PathType Leaf)) {
  Write-Output 'RESULT:2'
  exit 0
}
$cs = @'
using System;
using System.Runtime.InteropServices;

public static class VitalRecycleBinHelper {
    private const uint FO_DELETE = 0x0003;
    private const ushort FOF_SILENT = 0x0004;
    private const ushort FOF_NOCONFIRMATION = 0x0010;
    private const ushort FOF_ALLOWUNDO = 0x0040;
    private const ushort FOF_NOERRORUI = 0x0400;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct SHFILEOPSTRUCT64 {
        public IntPtr hwnd;
        public uint wFunc;
        public IntPtr pFrom;
        public IntPtr pTo;
        public ushort fFlags;
        [MarshalAs(UnmanagedType.Bool)]
        public bool fAnyOperationsAborted;
        public IntPtr hNameMappings;
        public string lpszProgressTitle;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 1)]
    private struct SHFILEOPSTRUCT32 {
        public IntPtr hwnd;
        public uint wFunc;
        public IntPtr pFrom;
        public IntPtr pTo;
        public ushort fFlags;
        [MarshalAs(UnmanagedType.Bool)]
        public bool fAnyOperationsAborted;
        public IntPtr hNameMappings;
        public string lpszProgressTitle;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHFileOperationW")]
    private static extern int SHFileOperation64(ref SHFILEOPSTRUCT64 lpFileOp);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHFileOperationW")]
    private static extern int SHFileOperation32(ref SHFILEOPSTRUCT32 lpFileOp);

    public static int MoveToRecycleBin(string filePath) {
        IntPtr pFrom = Marshal.StringToHGlobalUni(filePath + "\\0\\0");
        try {
            ushort flags = (ushort)(FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI);
            if (IntPtr.Size == 8) {
                var op = new SHFILEOPSTRUCT64 {
                    hwnd = IntPtr.Zero,
                    wFunc = FO_DELETE,
                    pFrom = pFrom,
                    pTo = IntPtr.Zero,
                    fFlags = flags,
                    fAnyOperationsAborted = false,
                    hNameMappings = IntPtr.Zero,
                    lpszProgressTitle = null
                };
                int code = SHFileOperation64(ref op);
                if (code == 0 && op.fAnyOperationsAborted) return -1;
                return code;
            } else {
                var op = new SHFILEOPSTRUCT32 {
                    hwnd = IntPtr.Zero,
                    wFunc = FO_DELETE,
                    pFrom = pFrom,
                    pTo = IntPtr.Zero,
                    fFlags = flags,
                    fAnyOperationsAborted = false,
                    hNameMappings = IntPtr.Zero,
                    lpszProgressTitle = null
                };
                int code = SHFileOperation32(ref op);
                if (code == 0 && op.fAnyOperationsAborted) return -1;
                return code;
            }
        } finally {
            Marshal.FreeHGlobal(pFrom);
        }
    }
}
'@
if (-not ('VitalRecycleBinHelper' -as [type])) {
  Add-Type -TypeDefinition $cs -Language CSharp
}
$code = [VitalRecycleBinHelper]::MoveToRecycleBin($target)
Write-Output ("RESULT:" + $code)
`.trim();

export function moveFileToWindowsRecycleBin(fullPath: string): Promise<RecycleBinResult> {
  if (process.platform !== 'win32') {
    return Promise.resolve({
      code: -2,
      message: 'Windows 환경 전용 휴지통 이동 기능',
    });
  }

  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', RECYCLE_BIN_PS_SCRIPT],
      {
        timeout: 20000,
        windowsHide: true,
        env: {
          ...process.env,
          VITAL_DELETE_TARGET: fullPath,
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          resolve({
            code: typeof (err as any).code === 'number' ? (err as any).code : -1,
            message: (stderr || err.message || 'PowerShell 휴지통 호출 오류').trim(),
          });
          return;
        }
        const match = String(stdout || '').match(/RESULT:(-?\d+)/);
        if (!match) {
          resolve({
            code: -1,
            message: (stderr || stdout || '휴지통 응답 파싱 실패').trim(),
          });
          return;
        }
        const code = parseInt(match[1], 10);
        resolve({ code });
      }
    );
  });
}

function normalizeRelPath(p: string): string {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .toLowerCase();
}

function isWindowsStylePath(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\');
}

function getPathApiForRoot(root: string) {
  return isWindowsStylePath(root) ? winPath : path.posix;
}

function isWithinAllowedRoots(targetPath: string, roots: string[]): { allowed: boolean; isExactRoot: boolean } {
  const pathApi = roots.some(isWindowsStylePath) || isWindowsStylePath(targetPath) ? winPath : path.posix;
  const normalizedTarget = pathApi.normalize(targetPath).toLowerCase();
  let isExactRoot = false;
  let allowed = false;

  for (const root of roots) {
    const normalizedRoot = pathApi.normalize(root).toLowerCase();
    const minRootLen = pathApi === winPath ? 3 : 1;
    const rootNoTrailing =
      normalizedRoot.length > minRootLen && normalizedRoot.endsWith(pathApi.sep)
        ? normalizedRoot.slice(0, -1)
        : normalizedRoot;
    const targetNoTrailing =
      normalizedTarget.length > minRootLen && normalizedTarget.endsWith(pathApi.sep)
        ? normalizedTarget.slice(0, -1)
        : normalizedTarget;

    if (targetNoTrailing === rootNoTrailing) {
      isExactRoot = true;
      allowed = true;
      break;
    }

    const rootWithSep = rootNoTrailing.endsWith(pathApi.sep)
      ? rootNoTrailing
      : rootNoTrailing + pathApi.sep;
    if (normalizedTarget.startsWith(rootWithSep)) {
      allowed = true;
    }
  }

  return { allowed, isExactRoot };
}

function sortFacetCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  );
}

export function recomputeArchiveFacets(items: ArchiveItem[]): ArchiveFacets {
  const years: Record<string, number> = {};
  const projects: Record<string, number> = {};
  const categories: Record<string, number> = {};

  for (const item of items) {
    if (item.year) {
      years[item.year] = (years[item.year] || 0) + 1;
    }
    if (item.project) {
      projects[item.project] = (projects[item.project] || 0) + 1;
    }
    if (item.category) {
      categories[item.category] = (categories[item.category] || 0) + 1;
    }
  }

  return {
    years: sortFacetCounts(years),
    projects: sortFacetCounts(projects),
    categories: sortFacetCounts(categories),
  };
}

// Per-index-path promise mutex to serialize atomic ARCHIVE_INDEX.json writes
const indexWriteLocks = new Map<string, Promise<unknown>>();

function withIndexWriteLock<T>(indexPath: string, task: () => Promise<T>): Promise<T> {
  const key = path.resolve(indexPath).toLowerCase();
  const prev = indexWriteLocks.get(key) || Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tail = next.finally(() => {
    if (indexWriteLocks.get(key) === tail) {
      indexWriteLocks.delete(key);
    }
  });
  indexWriteLocks.set(key, tail);
  return next;
}

export function removeFromArchiveIndexAtomic(
  indexFilePath: string,
  targetRelPath: string
): { removedCount: number; removedIds: string[]; totalIndexed: number } {
  if (!fs.existsSync(indexFilePath)) {
    return { removedCount: 0, removedIds: [], totalIndexed: 0 };
  }

  const raw = fs.readFileSync(indexFilePath, 'utf-8');
  const parsed: ArchiveIndexDocument = JSON.parse(raw);
  const items = Array.isArray(parsed.items) ? parsed.items : [];

  const targetRelNorm = normalizeRelPath(targetRelPath);
  const removedIds: string[] = [];
  const nextItems: ArchiveItem[] = [];

  for (const item of items) {
    const itemRelNorm = normalizeRelPath(item.relPath);
    // Match strictly by validated relative path (never by unverified itemId alone)
    if (targetRelNorm.length > 0 && itemRelNorm === targetRelNorm) {
      removedIds.push(item.id);
      continue;
    }
    nextItems.push(item);
  }

  if (removedIds.length === 0) {
    return { removedCount: 0, removedIds: [], totalIndexed: items.length };
  }

  const updated: ArchiveIndexDocument = {
    ...parsed,
    generatedAt: new Date().toISOString(),
    totalIndexed: nextItems.length,
    facets: recomputeArchiveFacets(nextItems),
    items: nextItems,
  };

  const tmpPath = `${indexFilePath}.tmp.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  try {
    fs.writeFileSync(tmpPath, JSON.stringify(updated), 'utf-8');
    fs.renameSync(tmpPath, indexFilePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }

  return {
    removedCount: removedIds.length,
    removedIds,
    totalIndexed: nextItems.length,
  };
}

function validateAgainstCustomRoots(
  rawPath: string,
  archiveRoot: string,
  allowedRoots: string[]
): { ok: true; fullPath: string } | { ok: false; status: number; error: string } {
  if (!rawPath || typeof rawPath !== 'string') {
    return { ok: false, status: 400, error: '삭제 대상 경로 누락' };
  }
  if (rawPath.includes('\0') || /%00/i.test(rawPath)) {
    return { ok: false, status: 400, error: '경로 Null 바이트 금지' };
  }

  let decodedPath = rawPath;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decodedPath);
      if (next === decodedPath) break;
      decodedPath = next;
    } catch {
      if (i === 0) {
        return { ok: false, status: 400, error: '잘못된 경로 URI 인코딩' };
      }
      break;
    }
  }
  if (decodedPath.includes('\0')) {
    return { ok: false, status: 400, error: '경로 Null 바이트 금지' };
  }

  const pathApi = getPathApiForRoot(archiveRoot);
  const fullPath = pathApi.isAbsolute(decodedPath)
    ? pathApi.resolve(decodedPath)
    : pathApi.resolve(archiveRoot, decodedPath);

  const check = isWithinAllowedRoots(fullPath, allowedRoots);
  if (!check.allowed) {
    return { ok: false, status: 403, error: '허용 경로 외부 파일 삭제 차단' };
  }
  if (check.isExactRoot) {
    return { ok: false, status: 403, error: '루트 디렉토리 삭제 차단' };
  }
  return { ok: true, fullPath };
}

export async function deleteArchiveTarget(
  options: DeleteArchiveTargetOptions
): Promise<DeleteArchiveTargetResponse> {
  if (options.confirm !== true) {
    return { ok: false, status: 400, error: '삭제 확인 승인(confirm: true) 필요' };
  }

  const archiveRoot = options.archiveRoot || ARCHIVE_ROOT;
  const allowedRoots = options.allowedRoots || ALLOWED_ROOTS;
  const indexFilePath = options.indexFilePath || DEFAULT_INDEX_FILE_PATH;
  const recycleFn = options.moveToRecycleBin || moveFileToWindowsRecycleBin;

  // Use canonical resolveAndValidatePath when operating under default production roots
  const usingDefaultRoots = !options.allowedRoots && !options.archiveRoot;
  const validated = usingDefaultRoots
    ? resolveAndValidatePath(options.rawPath)
    : validateAgainstCustomRoots(options.rawPath, archiveRoot, allowedRoots);

  if (!validated.ok) {
    return validated;
  }

  const { fullPath } = validated;
  const rootCheck = isWithinAllowedRoots(fullPath, allowedRoots);
  if (!rootCheck.allowed || rootCheck.isExactRoot) {
    return { ok: false, status: 403, error: '루트 또는 허용 외부 경로 삭제 차단' };
  }

  const pathApi = getPathApiForRoot(archiveRoot);
  const relFromArchive = pathApi.relative(archiveRoot, fullPath).replace(/\\/g, '/');
  const existsOnDisk = fs.existsSync(fullPath);

  let diskDeleted = false;
  let alreadyMissingOnDisk = false;

  if (existsOnDisk) {
    const lstat = fs.lstatSync(fullPath);
    if (lstat.isSymbolicLink()) {
      return { ok: false, status: 403, error: '심볼릭 링크 삭제 차단' };
    }
    if (!lstat.isFile()) {
      return { ok: false, status: 400, error: '폴더 삭제 불가 · 개별 파일만 삭제 가능' };
    }

    // Re-verify realpath to block junction/symlink escape attacks
    const realPath = fs.realpathSync(fullPath);
    const realCheck = isWithinAllowedRoots(realPath, allowedRoots);
    if (!realCheck.allowed || realCheck.isExactRoot) {
      return { ok: false, status: 403, error: '실제 경로 허용 범위 이탈 차단' };
    }

    const recycleResult = await recycleFn(fullPath);
    if (recycleResult.code !== 0) {
      if (recycleResult.code === 32 || recycleResult.code === 33) {
        return {
          ok: false,
          status: 423,
          code: recycleResult.code,
          error: '다른 프로그램 사용 중 · 파일 닫기 후 재시도',
        };
      }
      if (recycleResult.code === 5) {
        return {
          ok: false,
          status: 403,
          code: recycleResult.code,
          error: '파일 삭제 권한 부족',
        };
      }
      return {
        ok: false,
        status: 500,
        code: recycleResult.code,
        error: recycleResult.message
          ? `휴지통 이동 실패 (${recycleResult.message})`
          : `휴지통 이동 실패 (코드 ${recycleResult.code})`,
      };
    }

    diskDeleted = true;
  } else {
    alreadyMissingOnDisk = true;
  }

  const indexResult = await withIndexWriteLock(indexFilePath, async () =>
    removeFromArchiveIndexAtomic(indexFilePath, relFromArchive)
  );

  if (alreadyMissingOnDisk && indexResult.removedCount === 0) {
    return {
      ok: false,
      status: 404,
      error: '삭제 대상 파일 및 색인 항목 없음',
    };
  }

  return {
    ok: true,
    status: 200,
    id: indexResult.removedIds[0] ?? options.itemId ?? null,
    relPath: relFromArchive,
    fullPath,
    diskDeleted,
    alreadyMissingOnDisk,
    indexRemovedCount: indexResult.removedCount,
    totalIndexed: indexResult.totalIndexed,
    mode: diskDeleted ? 'recycle_bin' : 'index_cleanup',
  };
}
