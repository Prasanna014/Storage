import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { dirname } from 'path';

/**
 * Forces the operating system and USB HDD/SSD controller to flush a file's data
 * buffers directly to physical storage so sudden cable disconnects or power cuts
 * do not leave zero-byte or truncated files.
 */
export function fsyncPath(targetPath: string) {
  let fd: number | undefined;
  try {
    fd = openSync(targetPath, constants.O_RDONLY);
    fsyncSync(fd);
  } catch {
    // Some virtual or Windows directory handles do not allow O_RDONLY fsync; best-effort fallback.
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

function renameSyncWithRetry(source: string, target: string) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      renameSync(source, target);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (attempt === 5 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        throw error;
      }
      Atomics.wait(SLEEP_BUF, 0, 0, 25 * (attempt + 1));
    }
  }
}

/**
 * Flushes a writable file descriptor before closing (strongest guarantee on Windows & Linux USB drives).
 */
export function durableWriteText(targetPath: string, content: string, mode = 0o600) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  let fd: number | undefined;
  try {
    fd = openSync(tmpPath, 'w', mode);
    writeFileSync(fd, content, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSyncWithRetry(tmpPath, targetPath);
    fsyncPath(dirname(targetPath));
  } catch (error) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
    try { rmSync(tmpPath, { force: true }); } catch {}
    throw error;
  }
}

export function durableWriteJson(targetPath: string, value: unknown, mode = 0o600) {
  durableWriteText(targetPath, `${JSON.stringify(value, null, 2)}\n`, mode);
}

/**
 * Flushes the source file to disk and atomically moves it to the final human-readable destination.
 */
export function durableCommitFile(tempSourcePath: string, finalDestPath: string) {
  mkdirSync(dirname(finalDestPath), { recursive: true });
  fsyncPath(tempSourcePath);
  renameSyncWithRetry(tempSourcePath, finalDestPath);
  fsyncPath(finalDestPath);
  fsyncPath(dirname(finalDestPath));
}

/**
 * Copies a file safely through a temporary file with fsync before atomic rename
 * so partial copies are never visible if the drive disconnects mid-copy.
 */
export function durableCopyFile(sourcePath: string, finalDestPath: string) {
  mkdirSync(dirname(finalDestPath), { recursive: true });
  const tmpDest = `${finalDestPath}.${crypto.randomUUID()}.tmp`;
  try {
    copyFileSync(sourcePath, tmpDest, constants.COPYFILE_EXCL);
    fsyncPath(tmpDest);
    renameSyncWithRetry(tmpDest, finalDestPath);
    fsyncPath(finalDestPath);
    fsyncPath(dirname(finalDestPath));
  } catch (error) {
    if (existsSync(tmpDest)) {
      try { rmSync(tmpDest, { force: true }); } catch {}
    }
    throw error;
  }
}

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

/**
 * Sanitizes a file or folder name so it is 100% legal and readable across
 * Windows (NTFS/exFAT), macOS (exFAT/APFS), and Linux (Raspberry Pi).
 */
export function sanitizePortableName(rawName: string): string {
  const cleaned = rawName
    .replace(/[\x00-\x1f<>:"|?*]/g, '_')
    .replace(/[. ]+$/g, '') // Windows Explorer cannot open files/folders ending in a dot or space
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return '';
  const safe = WINDOWS_RESERVED_NAMES.test(cleaned) ? `_${cleaned}` : cleaned;
  return safe.slice(0, 180);
}
