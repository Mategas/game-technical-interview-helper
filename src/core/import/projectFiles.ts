import { classifyPath, isIgnoredDir, SAMPLE_ABOVE_BYTES, type RawFile } from './projectPacker';

/** A file with the path it had inside the picked or dropped folder. */
export interface PathedFile {
  file: File;
  path: string;
}

/** Files above this size are read only partially (they'll be sampled or skipped anyway). */
const READ_LIMIT = 2_000_000;
const PARTIAL_READ = 64_000;

function needsContent(path: string, size: number): boolean {
  const skip = classifyPath(path, size);
  // Credentials files are read so their (redacted) content can be included if the player insists.
  return skip === null || skip === 'credentials-file' || skip === 'too-large';
}

async function readBlob(blob: Blob, size: number): Promise<string> {
  if (size <= READ_LIMIT) return blob.text();
  return blob.slice(0, Math.max(PARTIAL_READ, SAMPLE_ABOVE_BYTES)).text();
}

/** Reads files picked with a folder input (webkitdirectory) or dropped as files. */
export async function readFileList(files: Iterable<File | PathedFile>): Promise<RawFile[]> {
  const out: RawFile[] = [];
  for (const item of files) {
    const file = item instanceof File ? item : item.file;
    const rel =
      item instanceof File
        ? (item as File & { webkitRelativePath?: string }).webkitRelativePath
        : item.path;
    const path = (rel || file.name).replace(/\\/g, '/');
    out.push({
      path,
      size: file.size,
      text: needsContent(path, file.size) ? await readBlob(file, file.size) : null,
    });
  }
  return out;
}

/** Reads a zipped project in the browser; nothing is uploaded anywhere. */
export async function readZip(zipFile: Blob): Promise<RawFile[]> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(zipFile);
  const out: RawFile[] = [];
  const entries = Object.values(zip.files).filter((e) => !e.dir && !e.name.startsWith('__MACOSX/'));
  for (const entry of entries) {
    // JSZip doesn't expose the uncompressed size publicly; read it from the internal data if present.
    const size =
      (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    const path = entry.name.replace(/\\/g, '/');
    if (!needsContent(path, size)) {
      out.push({ path, size, text: null });
      continue;
    }
    const text = await entry.async('string');
    out.push({ path, size: size || text.length, text });
  }
  return out;
}

/**
 * Files from a drag-and-drop, walking dropped folders (but not into node_modules, .git and the
 * like, which can hold hundreds of thousands of files).
 */
export async function filesFromDrop(dt: DataTransfer): Promise<PathedFile[]> {
  const entries = [...dt.items]
    .map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => Boolean(e));
  if (!entries.length) return [...dt.files].map((file) => ({ file, path: file.name }));
  const out: PathedFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      out.push({ file, path });
    } else if (entry.isDirectory && !isIgnoredDir(entry.name)) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // readEntries returns results in batches until it returns an empty array.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        );
        if (!batch.length) break;
        for (const child of batch) await walk(child, path);
      }
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}
