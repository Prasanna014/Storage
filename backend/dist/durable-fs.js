"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fsyncPath = fsyncPath;
exports.durableWriteText = durableWriteText;
exports.durableWriteJson = durableWriteJson;
exports.durableCommitFile = durableCommitFile;
exports.durableCopyFile = durableCopyFile;
exports.sanitizePortableName = sanitizePortableName;
const fs_1 = require("fs");
const path_1 = require("path");
function fsyncPath(targetPath) {
    let fd;
    try {
        fd = (0, fs_1.openSync)(targetPath, fs_1.constants.O_RDONLY);
        (0, fs_1.fsyncSync)(fd);
    }
    catch {
    }
    finally {
        if (fd !== undefined) {
            try {
                (0, fs_1.closeSync)(fd);
            }
            catch { }
        }
    }
}
function durableWriteText(targetPath, content, mode = 0o600) {
    (0, fs_1.mkdirSync)((0, path_1.dirname)(targetPath), { recursive: true });
    const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
    let fd;
    try {
        fd = (0, fs_1.openSync)(tmpPath, 'w', mode);
        (0, fs_1.writeFileSync)(fd, content, 'utf8');
        (0, fs_1.fsyncSync)(fd);
        (0, fs_1.closeSync)(fd);
        fd = undefined;
        (0, fs_1.renameSync)(tmpPath, targetPath);
        fsyncPath((0, path_1.dirname)(targetPath));
    }
    catch (error) {
        if (fd !== undefined) {
            try {
                (0, fs_1.closeSync)(fd);
            }
            catch { }
        }
        try {
            (0, fs_1.rmSync)(tmpPath, { force: true });
        }
        catch { }
        throw error;
    }
}
function durableWriteJson(targetPath, value, mode = 0o600) {
    durableWriteText(targetPath, `${JSON.stringify(value, null, 2)}\n`, mode);
}
function durableCommitFile(tempSourcePath, finalDestPath) {
    (0, fs_1.mkdirSync)((0, path_1.dirname)(finalDestPath), { recursive: true });
    fsyncPath(tempSourcePath);
    (0, fs_1.renameSync)(tempSourcePath, finalDestPath);
    fsyncPath(finalDestPath);
    fsyncPath((0, path_1.dirname)(finalDestPath));
}
function durableCopyFile(sourcePath, finalDestPath) {
    (0, fs_1.mkdirSync)((0, path_1.dirname)(finalDestPath), { recursive: true });
    const tmpDest = `${finalDestPath}.${crypto.randomUUID()}.tmp`;
    try {
        (0, fs_1.copyFileSync)(sourcePath, tmpDest, fs_1.constants.COPYFILE_EXCL);
        fsyncPath(tmpDest);
        (0, fs_1.renameSync)(tmpDest, finalDestPath);
        fsyncPath(finalDestPath);
        fsyncPath((0, path_1.dirname)(finalDestPath));
    }
    catch (error) {
        if ((0, fs_1.existsSync)(tmpDest)) {
            try {
                (0, fs_1.rmSync)(tmpDest, { force: true });
            }
            catch { }
        }
        throw error;
    }
}
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
function sanitizePortableName(rawName) {
    const cleaned = rawName
        .replace(/[\x00-\x1f<>:"|?*]/g, '_')
        .replace(/[. ]+$/g, '')
        .trim();
    if (!cleaned || cleaned === '.' || cleaned === '..')
        return '';
    const safe = WINDOWS_RESERVED_NAMES.test(cleaned) ? `_${cleaned}` : cleaned;
    return safe.slice(0, 180);
}
//# sourceMappingURL=durable-fs.js.map