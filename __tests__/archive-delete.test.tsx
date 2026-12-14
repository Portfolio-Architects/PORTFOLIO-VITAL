import { TextEncoder, TextDecoder } from 'util';

if (typeof global.TextEncoder === 'undefined') {
  global.TextEncoder = TextEncoder as any;
  global.TextDecoder = TextDecoder as any;
}

import fs from 'fs';
import os from 'os';
import path from 'path';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { deleteArchiveTarget, ArchiveIndexDocument } from '@/lib/archive-delete';
import { ArchiveExplorerView } from '@/components/archive/ArchiveExplorerView';
import { IntegratedShowcaseSection } from '@/components/dashboard/IntegratedShowcaseSection';
import { ArchiveItem } from '@/types/archive';

jest.mock('@/components/layout/LocalhostStatusHUD', () => ({
  LocalhostStatusHUD: () => <div data-testid="localhost-status-hud">HUD</div>,
}));

function makeTestItem(overrides: Partial<ArchiveItem> = {}): ArchiveItem {
  return {
    id: 'arc-test-1',
    name: '2026_기준 중위소득 80% & 검토서.hwpx',
    rawName: '2026_기준 중위소득 80% & 검토서.hwpx',
    relPath: '2026년/01_기획총괄_주요업무_행감/2026_기준 중위소득 80% & 검토서.hwpx',
    year: '2026년',
    project: '01_기획총괄_주요업무_행감',
    subFolder: '',
    ext: '.hwpx',
    category: 'doc',
    size: 4096,
    date: '2026-11-24',
    mtime: 1795400000,
    snippet: '검토서 샘플',
    keywords: ['기획총괄', '검토서'],
    imageCategory: null,
    matchReason: 'filename',
    ...overrides,
  };
}

describe('Archive Delete Core Logic (deleteArchiveTarget)', () => {
  let tmpRoot: string;
  let archiveDir: string;
  let indexPath: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vital-archive-del-'));
    archiveDir = path.join(tmpRoot, '_Organized_Archive');
    fs.mkdirSync(path.join(archiveDir, '2026년', '01_기획총괄_주요업무_행감'), { recursive: true });
    indexPath = path.join(tmpRoot, 'ARCHIVE_INDEX.json');

    const item1 = makeTestItem();
    const item2 = makeTestItem({
      id: 'arc-test-2',
      name: '2026_예산산출표.xlsx',
      rawName: '2026_예산산출표.xlsx',
      relPath: '2026년/01_기획총괄_주요업무_행감/2026_예산산출표.xlsx',
      ext: '.xlsx',
      category: 'sheet',
    });
    const ghostItem = makeTestItem({
      id: 'arc-ghost-3',
      name: 'already_gone.pdf',
      rawName: 'already_gone.pdf',
      relPath: '2026년/01_기획총괄_주요업무_행감/already_gone.pdf',
      ext: '.pdf',
      category: 'doc',
    });

    fs.writeFileSync(path.join(archiveDir, item1.relPath), 'sample-hwpx', 'utf-8');
    fs.writeFileSync(path.join(archiveDir, item2.relPath), 'sample-xlsx', 'utf-8');

    const doc: ArchiveIndexDocument = {
      generatedAt: '2026-11-24T00:00:00.000Z',
      archiveRoot: archiveDir,
      totalIndexed: 3,
      facets: {
        years: { '2026년': 3 },
        projects: { '01_기획총괄_주요업무_행감': 3 },
        categories: { doc: 2, sheet: 1 },
      },
      items: [item1, item2, ghostItem],
    };
    fs.writeFileSync(indexPath, JSON.stringify(doc), 'utf-8');
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('rejects requests without explicit confirm: true', async () => {
    const res = await deleteArchiveTarget({
      rawPath: '2026년/01_기획총괄_주요업무_행감/2026_예산산출표.xlsx',
      confirm: false,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(400);
  });

  it('blocks traversal, null bytes, root deletion, and directory deletion', async () => {
    const traversal = await deleteArchiveTarget({
      rawPath: '..%2F..%2FWindows%2Fwin.ini',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(traversal.ok).toBe(false);
    if (!traversal.ok) expect(traversal.status).toBe(403);

    const nullByte = await deleteArchiveTarget({
      rawPath: '2026년/test%00.hwpx',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(nullByte.ok).toBe(false);
    if (!nullByte.ok) expect(nullByte.status).toBe(400);

    const rootDel = await deleteArchiveTarget({
      rawPath: archiveDir,
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(rootDel.ok).toBe(false);
    if (!rootDel.ok) expect(rootDel.status).toBe(403);

    const dirDel = await deleteArchiveTarget({
      rawPath: '2026년/01_기획총괄_주요업무_행감',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(dirDel.ok).toBe(false);
    if (!dirDel.ok) expect(dirDel.status).toBe(400);
  });

  it('moves file with literal % to Recycle Bin and atomically updates ARCHIVE_INDEX.json facets', async () => {
    const mockRecycle = jest.fn(async (targetPath: string) => {
      fs.unlinkSync(targetPath);
      return { code: 0 };
    });

    const escaped = '2026년/01_기획총괄_주요업무_행감/2026_기준 중위소득 80%25 & 검토서.hwpx';
    const res = await deleteArchiveTarget({
      rawPath: escaped,
      itemId: 'arc-test-1',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
      moveToRecycleBin: mockRecycle,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.diskDeleted).toBe(true);
      expect(res.indexRemovedCount).toBe(1);
      expect(res.totalIndexed).toBe(2);
      expect(res.mode).toBe('recycle_bin');
    }
    expect(mockRecycle).toHaveBeenCalledTimes(1);

    const updated: ArchiveIndexDocument = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
    expect(updated.totalIndexed).toBe(2);
    expect(updated.items.map((x) => x.id)).toEqual(['arc-test-2', 'arc-ghost-3']);
    expect(updated.facets.categories).toEqual({ doc: 1, sheet: 1 });
  });

  it('returns 423 Locked and preserves ARCHIVE_INDEX.json when file is locked (code 32)', async () => {
    const mockRecycle = jest.fn(async () => ({ code: 32 }));

    const res = await deleteArchiveTarget({
      rawPath: '2026년/01_기획총괄_주요업무_행감/2026_예산산출표.xlsx',
      itemId: 'arc-test-2',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
      moveToRecycleBin: mockRecycle,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(423);
      expect(res.error).toContain('사용 중');
    }

    const unchanged: ArchiveIndexDocument = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
    expect(unchanged.totalIndexed).toBe(3);
  });

  it('cleans up ghost index entry when original file is already missing on disk', async () => {
    const mockRecycle = jest.fn(async () => ({ code: 0 }));

    const res = await deleteArchiveTarget({
      rawPath: '2026년/01_기획총괄_주요업무_행감/already_gone.pdf',
      itemId: 'arc-ghost-3',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
      moveToRecycleBin: mockRecycle,
    });

    expect(mockRecycle).not.toHaveBeenCalled();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.diskDeleted).toBe(false);
      expect(res.alreadyMissingOnDisk).toBe(true);
      expect(res.mode).toBe('index_cleanup');
      expect(res.totalIndexed).toBe(2);
    }
  });

  it('returns 404 when target exists on neither disk nor index', async () => {
    const res = await deleteArchiveTarget({
      rawPath: '2026년/01_기획총괄_주요업무_행감/nonexistent.hwpx',
      confirm: true,
      archiveRoot: archiveDir,
      allowedRoots: [archiveDir],
      indexFilePath: indexPath,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(404);
  });

  it('serializes concurrent deletions without losing updates in ARCHIVE_INDEX.json', async () => {
    const mockRecycle = jest.fn(async (targetPath: string) => {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      return { code: 0 };
    });

    const [r1, r2] = await Promise.all([
      deleteArchiveTarget({
        rawPath: '2026년/01_기획총괄_주요업무_행감/2026_기준 중위소득 80%25 & 검토서.hwpx',
        confirm: true,
        archiveRoot: archiveDir,
        allowedRoots: [archiveDir],
        indexFilePath: indexPath,
        moveToRecycleBin: mockRecycle,
      }),
      deleteArchiveTarget({
        rawPath: '2026년/01_기획총괄_주요업무_행감/2026_예산산출표.xlsx',
        confirm: true,
        archiveRoot: archiveDir,
        allowedRoots: [archiveDir],
        indexFilePath: indexPath,
        moveToRecycleBin: mockRecycle,
      }),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    const updated: ArchiveIndexDocument = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
    expect(updated.totalIndexed).toBe(1);
    expect(updated.items.map((x) => x.id)).toEqual(['arc-ghost-3']);
  });
});

describe('Archive Delete UI Integration (ArchiveExplorerView & IntegratedShowcaseSection)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens confirmation modal in ArchiveExplorerView, sends %25-escaped POST /api/archive/delete, and removes item on confirm', async () => {
    let liveItems: ArchiveItem[] = [
      makeTestItem(),
      makeTestItem({
        id: 'arc-test-2',
        name: '2026_예산산출표.xlsx',
        rawName: '2026_예산산출표.xlsx',
        relPath: '2026년/01_기획총괄_주요업무_행감/2026_예산산출표.xlsx',
        ext: '.xlsx',
        category: 'sheet',
      }),
    ];

    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.startsWith('/api/archive/delete')) {
        const body = JSON.parse(String(init?.body || '{}'));
        liveItems = liveItems.filter((it) => it.id !== body.id);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            id: body.id,
            diskDeleted: true,
            alreadyMissingOnDisk: false,
            indexRemovedCount: 1,
            totalIndexed: liveItems.length,
            mode: 'recycle_bin',
          }),
        };
      }
      if (urlStr.includes('/api/admin-ontology')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          generatedAt: '2026-11-24T00:00:00.000Z',
          totalIndexed: liveItems.length,
          totalMatched: liveItems.length,
          facets: { years: { '2026년': liveItems.length }, projects: {}, categories: {} },
          items: liveItems,
          cluster: liveItems[0]
            ? { anchor: liveItems[0], docs: [], sheets: [], images: [] }
            : null,
        }),
      };
    }) as any;

    render(<ArchiveExplorerView />);

    await waitFor(() => {
      expect(screen.getByTestId('archive-delete-btn-arc-test-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('archive-delete-btn-arc-test-1'));

    expect(screen.getByRole('dialog', { name: '파일 삭제' })).toBeInTheDocument();
    expect(screen.getByText('Windows 휴지통 이동 · 색인 즉시 제외')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('confirm-archive-delete-btn'));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/archive/delete',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            path: '2026년/01_기획총괄_주요업무_행감/2026_기준 중위소득 80%25 & 검토서.hwpx',
            id: 'arc-test-1',
            confirm: true,
          }),
        })
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '파일 삭제' })).not.toBeInTheDocument();
      expect(screen.queryByTestId('archive-delete-btn-arc-test-1')).not.toBeInTheDocument();
      expect(screen.getByText('휴지통 이동 · 색인 제외 완료')).toBeInTheDocument();
    });
  });

  it('keeps modal open and shows error message when delete API returns 423 Locked', async () => {
    const liveItems = [makeTestItem()];

    global.fetch = jest.fn(async (url: string | URL | Request) => {
      const urlStr = url.toString();
      if (urlStr.startsWith('/api/archive/delete')) {
        return {
          ok: false,
          status: 423,
          json: async () => ({
            error: '다른 프로그램 사용 중 · 파일 닫기 후 재시도',
          }),
        };
      }
      if (urlStr.includes('/api/admin-ontology')) {
        return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          generatedAt: '2026-11-24T00:00:00.000Z',
          totalIndexed: 1,
          totalMatched: 1,
          facets: { years: { '2026년': 1 }, projects: {}, categories: {} },
          items: liveItems,
          cluster: null,
        }),
      };
    }) as any;

    render(<ArchiveExplorerView />);

    await waitFor(() => {
      expect(screen.getByTestId('archive-delete-btn-arc-test-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('archive-delete-btn-arc-test-1'));
    fireEvent.click(screen.getByTestId('confirm-archive-delete-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('archive-delete-error')).toHaveTextContent(
        '다른 프로그램 사용 중 · 파일 닫기 후 재시도'
      );
    });
    expect(screen.getByRole('dialog', { name: '파일 삭제' })).toBeInTheDocument();
  });

  it('supports delete confirmation workflow from IntegratedShowcaseSection split view', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    let liveItems = [makeTestItem()];

    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.startsWith('/api/archive/delete')) {
        const body = JSON.parse(String(init?.body || '{}'));
        liveItems = liveItems.filter((it) => it.id !== body.id);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            id: body.id,
            diskDeleted: true,
            alreadyMissingOnDisk: false,
            indexRemovedCount: 1,
            totalIndexed: 0,
            mode: 'recycle_bin',
          }),
        };
      }
      if (urlStr.includes('/api/archive')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            generatedAt: '2026-11-24T00:00:00.000Z',
            totalIndexed: liveItems.length,
            totalMatched: liveItems.length,
            facets: { years: {}, projects: {}, categories: {} },
            items: liveItems,
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: [] }),
      };
    }) as any;

    render(
      <QueryClientProvider client={queryClient}>
        <IntegratedShowcaseSection defaultView="split" />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('showcase-split-delete-btn-arc-test-1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('showcase-split-delete-btn-arc-test-1'));
    expect(screen.getByRole('dialog', { name: '파일 삭제' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('confirm-archive-delete-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('showcase-split-delete-btn-arc-test-1')).not.toBeInTheDocument();
    });
  });
});
