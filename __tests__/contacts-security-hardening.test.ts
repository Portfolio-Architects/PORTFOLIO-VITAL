import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { StrictContactSchema, detectBlockedPipaSecret } from '@/lib/schemas';
import {
  serializeContactsForDisk,
  decryptContactsIfEncrypted,
  isEncryptedContactsEnvelope,
  resetContactsKeyCache,
} from '@/lib/server/contacts-crypto';
import {
  writeSheetData,
  readSheetData,
  backupSheet,
  invalidateSheetCache,
} from '@/lib/server/storage-service';

describe('CONTACTS PIPA Security Hardening (AES-256-GCM, 3-Backup Cap, Card/RRN Guard)', () => {
  const testKey = crypto.randomBytes(32).toString('hex');
  let tmpDir: string;
  const origTestDir = process.env.VITAL_TEST_DATA_DIR;
  const origEncKey = process.env.VITAL_CONTACTS_ENC_KEY;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vital-contacts-sec-'));
    process.env.VITAL_TEST_DATA_DIR = tmpDir;
    process.env.VITAL_CONTACTS_ENC_KEY = testKey;
    resetContactsKeyCache();
    invalidateSheetCache();
  });

  afterEach(() => {
    if (origTestDir === undefined) delete process.env.VITAL_TEST_DATA_DIR;
    else process.env.VITAL_TEST_DATA_DIR = origTestDir;
    if (origEncKey === undefined) delete process.env.VITAL_CONTACTS_ENC_KEY;
    else process.env.VITAL_CONTACTS_ENC_KEY = origEncKey;
    resetContactsKeyCache();
    invalidateSheetCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('encrypts CONTACTS on disk with AES-256-GCM and leaves zero plaintext phone/name', async () => {
    const sample = [
      {
        id: 'c-sec-1',
        name: '홍길동',
        phone: '010-5555-7777',
        email: 'hongtest@naver.com',
        notes: '일반 업무 담당자',
        createdAt: '2026-12-16T00:00:00.000Z',
        updatedAt: '2026-12-16T00:00:00.000Z',
      },
    ];

    await writeSheetData('CONTACTS', sample, { skipBackup: true });

    const diskRaw = fs.readFileSync(path.join(tmpDir, 'CONTACTS.json'), 'utf-8');
    const diskObj = JSON.parse(diskRaw);
    expect(isEncryptedContactsEnvelope(diskObj)).toBe(true);
    expect(diskRaw).not.toContain('010-5555-7777');
    expect(diskRaw).not.toContain('홍길동');
    expect(diskRaw).not.toContain('hongtest@naver.com');

    invalidateSheetCache('CONTACTS');
    const loaded = await readSheetData<typeof sample>('CONTACTS', { forceFresh: true });
    expect(loaded).toEqual(sample);
  });

  it('fails loudly when AES-256-GCM ciphertext or auth tag is tampered', () => {
    const serialized = serializeContactsForDisk([{ id: '1', name: '테스트' }], testKey);
    const env = JSON.parse(serialized);
    const badTag = Buffer.from(env.tag, 'base64');
    badTag[0] ^= 0xff;
    env.tag = badTag.toString('base64');
    expect(() => decryptContactsIfEncrypted(env, testKey)).toThrow();
  });

  it('caps CONTACTS backups strictly at 3 encrypted son files and creates 0 daily/weekly copies', async () => {
    const sample = [
      {
        id: 'c-bkp-1',
        name: '담당자',
        phone: '010-8888-9999',
        notes: '테스트',
        createdAt: '2026-12-16T00:00:00.000Z',
        updatedAt: '2026-12-16T00:00:00.000Z',
      },
    ];

    for (let i = 0; i < 5; i++) {
      await backupSheet('CONTACTS', sample, { force: true });
      await new Promise((r) => setTimeout(r, 15));
    }

    const sonDir = path.join(tmpDir, 'backups', 'CONTACTS');
    const sonFiles = fs.readdirSync(sonDir).filter((f) => f.endsWith('.json'));
    expect(sonFiles.length).toBe(3);

    // Every backup copy must also be encrypted (zero plaintext phone)
    for (const f of sonFiles) {
      const content = fs.readFileSync(path.join(sonDir, f), 'utf-8');
      expect(isEncryptedContactsEnvelope(JSON.parse(content))).toBe(true);
      expect(content).not.toContain('010-8888-9999');
    }

    expect(fs.existsSync(path.join(tmpDir, 'backups', 'daily', 'CONTACTS'))).toBe(false);
    expect(fs.existsSync(path.join(tmpDir, 'backups', 'weekly', 'CONTACTS'))).toBe(false);
  });

  it('blocks Luhn 16-digit card numbers and 13-digit RRNs in StrictContactSchema and writeSheetData', async () => {
    // Valid Luhn test card (Visa test number 4111-1111-1111-1111)
    const badCardContact = {
      id: 'c-bad-card',
      name: '부서 결제카드',
      phone: '000',
      notes: '4111-1111-1111-1111 / 04/30',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    };
    const badRrnContact = {
      id: 'c-bad-rrn',
      name: '테스트',
      phone: '010-3333-4444',
      notes: '주민번호 880101-1234567',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    };
    const goodContact = {
      id: 'c-good',
      name: '정상 담당자',
      phone: '010-3333-4444',
      notes: '내선 7116, 행사 담당',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    };

    expect(detectBlockedPipaSecret(badCardContact)).toContain('카드');
    expect(detectBlockedPipaSecret(badRrnContact)).toContain('주민등록번호');
    expect(detectBlockedPipaSecret(goodContact)).toBeNull();

    expect(StrictContactSchema.safeParse(badCardContact).success).toBe(false);
    expect(StrictContactSchema.safeParse(badRrnContact).success).toBe(false);
    expect(StrictContactSchema.safeParse(goodContact).success).toBe(true);

    await expect(writeSheetData('CONTACTS', [badCardContact], { skipBackup: true })).rejects.toThrow(
      'PIPA_SECRET_BLOCKED'
    );
  });
});
