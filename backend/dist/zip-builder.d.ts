export interface ZipEntryInput {
    name: string;
    data: Buffer;
    modifiedAt?: Date;
}
export declare function buildZipBuffer(entries: ZipEntryInput[]): Buffer;
