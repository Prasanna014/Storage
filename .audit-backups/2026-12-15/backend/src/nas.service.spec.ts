import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { AuthService } from './auth.service';
import { NasService } from './nas.service';
import { FamilyStorageService } from './family-storage.service';
import { AuthenticatedUser, Role } from './auth.types';

describe('NasService backups', () => {
  let dataRoot: string;
  let backupRoot: string;
  let service: NasService;
  const admin: AuthenticatedUser = { id: 'admin-id', username: 'admin', displayName: 'Admin', role: Role.ADMIN };

  beforeEach(() => {
    dataRoot = mkdtempSync(join(tmpdir(), 'mynas-backup-data-'));
    backupRoot = mkdtempSync(join(tmpdir(), 'mynas-backup-target-'));
    process.env.MYNAS_DATA_ROOT = dataRoot;
    process.env.MYNAS_BACKUP_ROOT = backupRoot;
    delete process.env.MYNAS_REQUIRE_MOUNTED_STORAGE;
    service = new NasService({} as FamilyStorageService, {} as AuthService);
    writeFileSync(join(dataRoot, 'sample.bin'), Buffer.from('customer file content'));
  });

  afterEach(() => {
    rmSync(dataRoot, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  });

  it('copies customer files and verifies their snapshot checksums', async () => {
    const job = service.createBackupJob(admin, 'full-copy', 1);
    const snapshot = await service.runBackupJob(admin, job.id);
    const copiedFile = join(backupRoot, job.id, snapshot.lastSnapshotId!, 'customer-data', 'sample.bin');

    expect(readFileSync(copiedFile, 'utf8')).toBe('customer file content');
    await expect(service.verifyBackupJob(admin, job.id, snapshot.lastSnapshotId!))
      .resolves.toMatchObject({ verified: true, failures: [] });
  });

  it('keeps private files inaccessible to administrators unless explicitly shared', async () => {
    const member: AuthenticatedUser = { id: 'member-id', username: 'member', displayName: 'Member', role: Role.FAMILY_USER };
    const file = {
      id: 'private-file-id', name: 'private.txt', type: 'document', size: 7, modifiedAt: new Date().toISOString(),
      owner: member.displayName, ownerId: member.id, relativePath: `${member.id}/${'private-file-id'}`, shared: false,
    };
    const contentPath = join(dataRoot, 'files', member.id, file.id);
    mkdirSync(join(dataRoot, 'files', member.id), { recursive: true });
    writeFileSync(contentPath, 'private');
    writeFileSync(join(dataRoot, '.mynas-index.json'), `${JSON.stringify([file])}\n`);

    expect(service.listFiles(member)).toEqual([expect.objectContaining({ id: file.id })]);
    expect(service.listFiles(admin)).toEqual([]);
    expect(() => service.download(admin, file.id)).toThrow('You do not have access to this file');

    writeFileSync(join(dataRoot, '.nas-system', 'family-shares.json'), `${JSON.stringify([{
      id: 'explicit-share-id', fileId: file.id, ownerId: member.id, recipientUserId: admin.id, permission: 'DOWNLOAD',
      createdAt: new Date().toISOString(),
    }])}\n`);
    expect(service.listFiles(admin)).toEqual([expect.objectContaining({ id: file.id })]);
    expect(service.download(admin, file.id).file.id).toBe(file.id);

    const uploadId = '00000000-0000-4000-8000-000000000001';
    writeFileSync(join(dataRoot, '.nas-system', 'uploads', 'sessions.json'), `${JSON.stringify([{
      id: uploadId, ownerId: member.id, owner: member.displayName, name: 'pending.txt', expectedSize: 7, receivedSize: 0,
      createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }])}\n`);
    expect(() => service.uploadStatus(admin, uploadId)).toThrow('You do not have access to this upload');
    expect(service.uploadStatus(member, uploadId)).toMatchObject({ id: uploadId, name: 'pending.txt' });

    const ownerDownload = service.download(member, file.id);
    const chunks: Buffer[] = [];
    for await (const chunk of ownerDownload.stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe('private');
  });
});