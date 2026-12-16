import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { getDomainSchema } from '@/lib/schemas';
import { RAGEngine } from '@/lib/rag/rag-engine';
import {
  withLock,
  readSheetData,
  writeSheetData,
  getSheetFilePath,
} from '@/lib/server/storage-service';
import { validateBudgetEntryMutation } from '@/lib/server/budget-validator';

// Allowed sheets
const ALLOWED_SHEETS = new Set([
  'TASKS', 'MEETINGS', 'PROJECTS',
  'BUDGET_CATEGORIES', 'BUDGET_ENTRIES',
  'BUDGET_SIMULATIONS',
  'INVENTORY', 'STOCK_CHANGES',
  'SIGNAL_LOG',
  'MAP_CUSTOMIZATION',
  'PLANNING_MAP_CUSTOMIZATION',
  'DELETED_SIGNALS', 'GLOBAL_TOMBSTONES',
  'EXTERNAL_DOCS',
  'CLASSIFICATION_WORDS',
  'SCHEDULES',
  'CONTACTS',
  'WORKING_MEMORY',
  'ADMIN_DOC_INDEX',
  'WEEKLY_REPORTS'
]);

function validateSheet(sheet: string): boolean {
  return ALLOWED_SHEETS.has(sheet) || sheet.startsWith('WIKI_DOC_');
}

// PIPA Rule Q: CONTACTS 시트 내 카드번호(16자리 Luhn) 및 주민/외국인등록번호(13자리) 평문 저장 차단
function isLuhnCard16(digits: string): boolean {
  if (digits.length !== 16 || !/^[34569]\d{15}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let d = Number(digits[15 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function detectBlockedPipaSecret(payload: unknown): string | null {
  const texts: string[] = [];
  const collect = (val: unknown) => {
    if (typeof val === 'string') texts.push(val);
    else if (Array.isArray(val)) val.forEach(collect);
    else if (val && typeof val === 'object') Object.values(val).forEach(collect);
  };
  collect(payload);

  const cardRe = /(?<![\d*-])([34569]\d{3})[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})(?![\d*-])/g;
  const rrnRe = /(?<![\d*-])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s-]?[1-8]\d{6}(?![\d*-])/;

  for (const t of texts) {
    if (rrnRe.test(t)) return '주민등록번호 또는 외국인등록번호 원문은 연락처에 저장할 수 없습니다.';
    let m: RegExpExecArray | null;
    cardRe.lastIndex = 0;
    while ((m = cardRe.exec(t)) !== null) {
      if (isLuhnCard16(m[1] + m[2] + m[3] + m[4])) {
        return '신용/체크카드 16자리 번호는 연락처에 저장할 수 없습니다.';
      }
    }
  }
  return null;
}

// Backward-compatible export of withSheetLock
export async function withSheetLock<T>(sheet: string, fn: () => Promise<T>): Promise<T> {
  return withLock(sheet, fn);
}

// 단일 행 O(1) 증분 Zod 스키마 유효성 검증 함수 (add / update 시 사용)
function validateSingleItemPayload(sheet: string, item: any): boolean {
  const schema = getDomainSchema(sheet);
  if (schema && typeof (schema as any).safeParse === 'function') {
    const parsed = (schema as any).safeParse(item);
    if (!parsed.success) {
      console.error(`[Zod Gatekeeper Error] Invalid single item in sheet ${sheet}:`, parsed.error.format());
      return false;
    }
  }
  return true;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sheet = searchParams.get('sheet');
  const metaOnly = searchParams.get('meta') === 'true';

  if (!sheet) {
    return NextResponse.json({ success: false, error: 'Missing sheet parameter' }, { status: 400 });
  }

  if (!validateSheet(sheet)) {
    return NextResponse.json({ success: false, error: 'Invalid sheet name' }, { status: 400 });
  }

  try {
    const filePath = getSheetFilePath(sheet);
    let stats: { mtimeMs: number; size: number };
    try {
      const fsStats = await fs.stat(filePath);
      stats = { mtimeMs: fsStats.mtimeMs, size: fsStats.size };
    } catch (err: any) {
      if (err.code === 'ENOENT') {
        stats = { mtimeMs: 0, size: 0 };
      } else {
        throw err;
      }
    }

    if (metaOnly) {
      return NextResponse.json({
        success: true,
        data: {
          mtime: stats.mtimeMs,
          size: stats.size
        }
      });
    }

    const clientMtime = Number(searchParams.get('clientMtime') || '0');
    const clientSize = Number(searchParams.get('clientSize') || '0');

    if (clientMtime && clientSize && clientMtime === stats.mtimeMs && clientSize === stats.size) {
      return NextResponse.json({ success: true, notModified: true, mtime: stats.mtimeMs, size: stats.size });
    }

    const data = await readSheetData<any[]>(sheet, { knownMtimeMs: stats.mtimeMs });
    return NextResponse.json({ success: true, data, mtime: stats.mtimeMs, size: stats.size });
  } catch (e) {
    console.error(`[API GET Error] Failed to read data for sheet ${sheet}:`, e);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { sheet, action, data, id } = body;

    if (!sheet || !action) {
      return NextResponse.json({ success: false, error: 'Missing sheet or action' }, { status: 400 });
    }

    if (!validateSheet(sheet)) {
      return NextResponse.json({ success: false, error: 'Invalid sheet name' }, { status: 400 });
    }

    return await withSheetLock(sheet, async () => {
      let rows: any[] = [];
      if (action !== 'replace') {
        rows = await readSheetData<any[]>(sheet);
      }

      if (sheet === 'BUDGET_ENTRIES' && (action === 'add' || action === 'update')) {
        const categories = await readSheetData<any[]>('BUDGET_CATEGORIES');
        const validation = validateBudgetEntryMutation({
          action,
          entryData: data,
          entryId: id,
          currentEntries: rows,
          categories,
        });

        if (!validation.valid) {
          return NextResponse.json(
            { success: false, error: validation.error, code: validation.code },
            { status: validation.status }
          );
        }
      }

      if (sheet === 'CONTACTS' && (action === 'add' || action === 'update' || action === 'replace')) {
        const pipaBlockMsg = detectBlockedPipaSecret(data);
        if (pipaBlockMsg) {
          return NextResponse.json(
            { success: false, error: pipaBlockMsg, code: 'PIPA_SECRET_BLOCKED' },
            { status: 400 }
          );
        }
      }

      let skipFullValidation = false;

      switch (action) {
        case 'add': {
          if (!data || Array.isArray(data)) {
            return NextResponse.json({ success: false, error: 'Invalid data for add' }, { status: 400 });
          }
          const cleanData = typeof data === 'object' && data !== null && '_enc' in data 
            ? (() => { const copy = { ...data }; delete (copy as any)._enc; return copy; })()
            : data;
          if (!validateSingleItemPayload(sheet, cleanData)) {
            throw new Error(`[Zod validation failed] Data structure is invalid for sheet: ${sheet}`);
          }
          rows.push(cleanData);
          skipFullValidation = true;
          break;
        }
        case 'update': {
          if (!id || !data || Array.isArray(data)) {
            return NextResponse.json({ success: false, error: 'Missing id or data for update' }, { status: 400 });
          }
          const idx = rows.findIndex((r: any) => r.id === id);
          if (idx === -1) {
            return NextResponse.json({ success: false, error: 'ID not found' }, { status: 404 });
          }
          const cleanData = typeof data === 'object' && data !== null && '_enc' in data 
            ? (() => { const copy = { ...data }; delete (copy as any)._enc; return copy; })()
            : data;
          const targetRow = { ...rows[idx] };
          if ('_enc' in targetRow) delete targetRow._enc;
          const updatedRow = { ...targetRow, ...cleanData };
          if (!validateSingleItemPayload(sheet, updatedRow)) {
            throw new Error(`[Zod validation failed] Data structure is invalid for sheet: ${sheet}`);
          }
          rows[idx] = updatedRow;
          skipFullValidation = true;
          break;
        }
        case 'delete': {
          if (!id) {
            return NextResponse.json({ success: false, error: 'Missing id for delete' }, { status: 400 });
          }
          const before = rows.length;
          rows = rows.filter((r: any) => r.id !== id);
          if (rows.length === before) {
            return NextResponse.json({ success: true, alreadyDeleted: true });
          }
          skipFullValidation = true;
          break;
        }
        case 'replace': {
          rows = Array.isArray(data) ? data.map(item => {
            if (item && typeof item === 'object' && '_enc' in item) {
              const copy = { ...item };
              delete (copy as any)._enc;
              return copy;
            }
            return item;
          }) : [];
          skipFullValidation = false;
          break;
        }
        default:
          return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
      }

      const { mtimeMs: mtime, size } = await writeSheetData(sheet, rows, { skipValidation: skipFullValidation });

      // RAG 임베딩 자동 색인 트리거 (sheet가 WIKI_DOC_로 시작하는 경우)
      if (sheet.startsWith('WIKI_DOC_')) {
        const nodeId = sheet.replace('WIKI_DOC_', '');
        let nodeLabel = nodeId;
        try {
          const mapCustomFilePath = path.join(process.cwd(), 'data', 'MAP_CUSTOMIZATION.json');
          const mapCustomContent = await fs.readFile(mapCustomFilePath, 'utf-8');
          const mapCustomData = JSON.parse(mapCustomContent);
          
          // customNodes 및 overrides에서 라벨 탐색
          const customNodes = mapCustomData?.customNodes || mapCustomData?.[0]?.customNodes || [];
          const overrides = mapCustomData?.overrides || mapCustomData?.[0]?.overrides || {};
          
          const node = customNodes.find((n: any) => n.id === nodeId);
          if (node) {
            const override = overrides[nodeId];
            nodeLabel = override?.customLabel || node.label || nodeId;
          } else if (nodeId.startsWith('leaf-kw-')) {
            nodeLabel = nodeId.replace('leaf-kw-', '');
          }
        } catch (err) {
          console.warn('[API Data POST] Failed to resolve node label for RAG index, fallback to ID:', err);
        }

        // 비동기로 RAG 임베딩 갱신
        if (rows.length > 0 && rows[0].blocks) {
          RAGEngine.updateNodeEmbedding(nodeId, nodeLabel, rows[0].blocks).catch((err: unknown) => {
            console.error('[API Data POST] Failed to update RAG embedding:', err);
          });
        }
      }

      return NextResponse.json({ success: true, mtime, size });
    });

  } catch (e) {
    console.error(e);
    return NextResponse.json({ success: false, error: 'Internal error' }, { status: 500 });
  }
}
