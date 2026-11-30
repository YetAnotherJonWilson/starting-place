/**
 * The source download (`builder/ui-spec.md` § 1 item 11; `notes/experiment-log.md` entry 40
 * point 4, in appspec-design-deploy): the built files packed with JSZip, as the old builder's
 * exporter did (`atproto-app-builder: src/app/export/ZipExporter.ts`), and handed to the
 * browser's own download, which needs no progress of its own. JSZip is loaded only here, at
 * Generate.
 */

import type { GeneratedFile } from "../generator/files";

/** The files as one ZIP. */
export async function zipOf(files: readonly GeneratedFile[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const file of files) zip.file(file.path, file.content);
  return zip.generateAsync({ type: "blob" });
}

/** The files downloaded as `<name>.zip`. */
export async function downloadZip(files: readonly GeneratedFile[], name: string): Promise<void> {
  const url = URL.createObjectURL(await zipOf(files));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
