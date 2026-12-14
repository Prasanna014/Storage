export declare function fsyncPath(targetPath: string): void;
export declare function durableWriteText(targetPath: string, content: string, mode?: number): void;
export declare function durableWriteJson(targetPath: string, value: unknown, mode?: number): void;
export declare function durableCommitFile(tempSourcePath: string, finalDestPath: string): void;
export declare function durableCopyFile(sourcePath: string, finalDestPath: string): void;
export declare function sanitizePortableName(rawName: string): string;
