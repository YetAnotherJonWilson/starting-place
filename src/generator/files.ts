/**
 * One file the generator writes: its path inside the project, and its contents
 * (`notes/experiment-log.md` entry 40, in appspec-design). Text files carry a string; the
 * packed library files of the deployed copy may carry bytes.
 */
export interface GeneratedFile {
  path: string;
  content: string | Uint8Array;
}
