import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { RecoveryService } from './recovery.service';
import { AuthenticatedUser, Role } from './auth.types';

describe('RecoveryService dual-resident metadata & burned-Pi rebuild', () => {
  let hddRoot: string;
  let piMirrorRoot: string;
  let service: RecoveryService;
  const admin: AuthenticatedUser = { id: 'admin-1', username: 'owner', displayName: 'Owner', role: Role.ADMIN };

  beforeEach(() => {
    hddRoot = mkdtempSync(join(tmpdir(), 'mynas-hdd-'));
    piMirrorRoot = mkdtempSync(join(tmpdir(), 'mynas-pi-mirror-'));
    process.env.MYNAS_DATA_ROOT = hddRoot;
    process.env.MYNAS_LOCAL_METADATA_BACKUP_ROOT = piMirrorRoot;
    mkdirSync(join(hddRoot, 'files', 'user-1'), { recursive: true });
    mkdirSync(join(hddRoot, '.nas-system'), { recursive: true });

    writeFileSync(join(hddRoot, '.mynas-users.json'), JSON.stringify([
      { id: 'user-1', username: 'mother', displayName: 'Mother', role: 'FAMILY_USER', enabled: true, passwordHash: '$argon2id$stub', createdAt: new Date().toISOString() },
    ]));
    writeFileSync(join(hddRoot, '.mynas-index.json'), JSON.stringify([
      { id: 'file-1', name: 'family-photo.jpg', type: 'image', size: 12, modifiedAt: new Date().toISOString(), owner: 'Mother', ownerId: 'user-1', relativePath: 'user-1/file-1', shared: false },
    ]));
    writeFileSync(join(hddRoot, 'files', 'user-1', 'file-1'), 'photo-bytes!');

    service = new RecoveryService();
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
    rmSync(hddRoot, { recursive: true, force: true });
    rmSync(piMirrorRoot, { recursive: true, force: true });
  });

  it('keeps SHA-256 verified metadata bundles in sync on both HDD and Pi local storage', () => {
    const status = service.status();
    expect(status.dualResidentProtected).toBe(true);
    expect(status.inSync).toBe(true);
    expect(status.replaceableOnNewPi).toBe(true);
    expect(status.mirrors.hdd.verified).toBe(true);
    expect(status.mirrors.piLocal.verified).toBe(true);
    expect(status.mirrors.hdd.bundleSha256).toBe(status.mirrors.piLocal.bundleSha256);

    const verification = service.verify(admin);
    expect(verification.healthy).toBe(true);
    expect(verification.missingFromDisk).toEqual([]);
    expect(verification.unindexedOnDisk).toEqual([]);
  });

  it('rebuilds full NAS metadata and recovers orphan files when plugged into a brand-new replacement Raspberry Pi', () => {
    // Simulate: Raspberry Pi burned (new Pi has empty local mirror) AND active root JSON index wiped/damaged,
    // plus an extra unindexed file exists on the HDD.
    rmSync(piMirrorRoot, { recursive: true, force: true });
    mkdirSync(piMirrorRoot, { recursive: true });
    writeFileSync(join(hddRoot, '.mynas-index.json'), '[]');
    writeFileSync(join(hddRoot, '.mynas-users.json'), '[]');
    writeFileSync(join(hddRoot, 'files', 'user-1', 'orphan-video.mp4'), 'orphan-video-bytes');

    const rebuilt = service.rebuildFromMirror(admin.id, 'hdd');
    expect(rebuilt.sourceUsed).toBe('hdd');
    expect(rebuilt.restoredUsers).toBe(1);
    expect(rebuilt.recoveredOrphans).toContain('user-1/orphan-video.mp4');
    expect(rebuilt.status.inSync).toBe(true);
    expect(rebuilt.status.mirrors.piLocal.verified).toBe(true);

    const usersAfter = JSON.parse(readFileSync(join(hddRoot, '.mynas-users.json'), 'utf8')) as Array<{ username: string }>;
    const filesAfter = JSON.parse(readFileSync(join(hddRoot, '.mynas-index.json'), 'utf8')) as Array<{ name: string }>;
    expect(usersAfter.map((u) => u.username)).toEqual(['mother']);
    expect(filesAfter.map((f) => f.name)).toEqual(expect.arrayContaining(['family-photo.jpg', 'recovered-orphan-video.mp4']));
  });
});
