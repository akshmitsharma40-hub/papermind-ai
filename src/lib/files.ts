/**
 * File checks shared by the uploader and the extractor.
 * These helpers use only standard browser APIs, so the parser tests can run them in Node.
 */

export const ACCEPTED_EXTENSIONS = [
  'pdf',
  'docx',
  'txt',
  'md',
  'csv',
  'tsv',
  'xlsx',
  'xls',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'zip',
];

export const MAX_FILE_MB = 40;
/** Largest number of papers taken from one ZIP file. */
export const MAX_ZIP_FILES = 24;
/** Largest total of unpacked bytes taken from one ZIP file. */
const MAX_ZIP_TOTAL_MB = 120;
/** Parsed text longer than this is rejected, because the parser would freeze the page. */
export const MAX_TEXT_CHARS = 2_000_000;

export function getExtension(fileName: string): string {
  return fileName.toLowerCase().split('.').pop() ?? '';
}

export function isSupportedFile(file: File): boolean {
  return ACCEPTED_EXTENSIONS.includes(getExtension(file.name));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

function isUtf16Bom(bytes: Uint8Array): boolean {
  return startsWith(bytes, [0xff, 0xfe]) || startsWith(bytes, [0xfe, 0xff]);
}

/**
 * Checks that the first bytes of a file match the type named by its extension.
 * Returns a plain message when the content does not match, or null when it is fine.
 */
export function contentError(fileName: string, header: Uint8Array): string | null {
  const ext = getExtension(fileName);
  switch (ext) {
    case 'pdf': {
      const head = ascii(header, 0, Math.min(header.length, 1024));
      return head.includes('%PDF-')
        ? null
        : 'This .pdf file does not contain valid PDF data. It may be damaged or renamed.';
    }
    case 'docx':
    case 'xlsx':
      return startsWith(header, [0x50, 0x4b, 0x03, 0x04])
        ? null
        : `This .${ext} file is not a valid Office document. Its content does not match the file type.`;
    case 'xls':
      return startsWith(header, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
        ? null
        : 'This .xls file is not a valid Excel workbook. Its content does not match the file type.';
    case 'png':
      return startsWith(header, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? null
        : 'This .png file is not a valid PNG image. Its content does not match the file type.';
    case 'jpg':
    case 'jpeg':
      return startsWith(header, [0xff, 0xd8, 0xff])
        ? null
        : 'This image is not a valid JPG file. Its content does not match the file type.';
    case 'webp':
      return ascii(header, 0, 4) === 'RIFF' && ascii(header, 8, 12) === 'WEBP'
        ? null
        : 'This .webp file is not a valid WebP image. Its content does not match the file type.';
    case 'txt':
    case 'md':
    case 'csv':
    case 'tsv':
      if (!isUtf16Bom(header) && header.includes(0)) {
        return `This .${ext} file looks like binary data, not plain text.`;
      }
      return null;
    default:
      return null;
  }
}

/** Reads a plain text file, including UTF-16 files saved by some Windows editors. */
export async function readTextContent(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (startsWith(bytes, [0xef, 0xbb, 0xbf])) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  return new TextDecoder('utf-8').decode(bytes);
}

function mimeForExtension(ext: string): string {
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'csv':
      return 'text/csv';
    default:
      return 'text/plain';
  }
}

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
  );
}

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const source = new Blob([data as BlobPart]).stream();
  const reader = source.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error('too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export interface ZipExpansion {
  files: File[];
  /** Names of entries that were left out, with a short reason. */
  skipped: string[];
}

/**
 * Opens a ZIP archive in the browser and returns its supported papers as separate files.
 * Only the central directory is trusted for offsets, and every entry is size-limited.
 */
export async function expandZipFile(file: File): Promise<ZipExpansion> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && !startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    throw new Error('This ZIP file is not valid. Its content does not match the file type.');
  }
  let eocd = -1;
  const first = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= first; i -= 1) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('This ZIP file is damaged or incomplete.');
  const totalEntries = u16(bytes, eocd + 10);
  const dirSize = u32(bytes, eocd + 12);
  const dirOffset = u32(bytes, eocd + 16);
  if (totalEntries === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) {
    throw new Error('ZIP64 files are not supported. Split the archive and upload the papers directly.');
  }
  if (dirOffset + dirSize > bytes.length) throw new Error('This ZIP file is damaged or incomplete.');

  const files: File[] = [];
  const skipped: string[] = [];
  const perFileLimit = MAX_FILE_MB * 1024 * 1024;
  const totalLimit = MAX_ZIP_TOTAL_MB * 1024 * 1024;
  let totalOut = 0;
  let pos = dirOffset;
  let seen = 0;
  while (seen < totalEntries && pos + 46 <= dirOffset + dirSize) {
    if (u32(bytes, pos) !== 0x02014b50) break;
    const flags = u16(bytes, pos + 8);
    const method = u16(bytes, pos + 10);
    const compSize = u32(bytes, pos + 20);
    const uncompSize = u32(bytes, pos + 24);
    const nameLen = u16(bytes, pos + 28);
    const extraLen = u16(bytes, pos + 30);
    const commentLen = u16(bytes, pos + 32);
    const localOffset = u32(bytes, pos + 42);
    if (pos + 46 + nameLen > bytes.length) break;
    const entryName = new TextDecoder('utf-8').decode(bytes.subarray(pos + 46, pos + 46 + nameLen)).replace(/\\/g, '/');
    pos += 46 + nameLen + extraLen + commentLen;
    seen += 1;

    const base = entryName.split('/').pop() ?? '';
    if (!base || entryName.endsWith('/') || entryName.split('/').includes('__MACOSX') || base.startsWith('.')) {
      continue;
    }
    const ext = getExtension(base);
    if (ext === 'zip') {
      skipped.push(`${base} (nested ZIP)`);
      continue;
    }
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      skipped.push(`${base} (unsupported type)`);
      continue;
    }
    if (flags & 1) {
      throw new Error('This ZIP file is password-protected. Remove the password and try again.');
    }
    if (files.length >= MAX_ZIP_FILES) {
      skipped.push(`${base} (over ${MAX_ZIP_FILES} files)`);
      continue;
    }
    if (uncompSize > perFileLimit) {
      skipped.push(`${base} (larger than ${MAX_FILE_MB} MB)`);
      continue;
    }
    if (totalOut + uncompSize > totalLimit) {
      skipped.push(`${base} (archive is too large)`);
      continue;
    }
    if (localOffset + 30 > bytes.length || u32(bytes, localOffset) !== 0x04034b50) {
      skipped.push(`${base} (damaged entry)`);
      continue;
    }
    const dataStart = localOffset + 30 + u16(bytes, localOffset + 26) + u16(bytes, localOffset + 28);
    if (dataStart + compSize > bytes.length) {
      skipped.push(`${base} (damaged entry)`);
      continue;
    }
    const packed = bytes.subarray(dataStart, dataStart + compSize);
    let data: Uint8Array;
    try {
      if (method === 0) {
        data = packed;
      } else if (method === 8) {
        data = await inflateRaw(packed, perFileLimit);
      } else {
        skipped.push(`${base} (unsupported compression)`);
        continue;
      }
    } catch {
      skipped.push(`${base} (could not be unpacked)`);
      continue;
    }
    if (data.length > perFileLimit) {
      skipped.push(`${base} (larger than ${MAX_FILE_MB} MB)`);
      continue;
    }
    totalOut += data.length;
    files.push(new File([data as BlobPart], base, { type: mimeForExtension(ext) }));
  }
  files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { files, skipped };
}
