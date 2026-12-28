/**
 * Where the pictures go, and the record kept beside them, which the project dashboard reads
 * (`dashboard/read/shots.mjs`, appspec-design). Git ignores the folder.
 */
import { join } from 'node:path';

export const FOLDER = join(import.meta.dirname, '..', '..', 'shots');
export const RECORD = join(FOLDER, 'shots.json');

/** The two windows each picture is taken in: the sizes the dashboard shows a drawing at. */
export const SIZES = {
  wide: { width: 1360, height: 820 },
  narrow: { width: 390, height: 760 },
} as const;
export type Size = keyof typeof SIZES;

export const fileOf = (name: string, size: Size): string => `${name}-${size}.png`;

/** One try at one size: its file, or why it could not be taken. */
export interface Try {
  file?: string;
  problem?: string;
  at: string;
  /** The commit the site was at, and whether its code had changed since that commit. */
  commit: string;
  changed: boolean;
}

export interface ShotsRecord {
  pictures: Record<string, { shows: string } & Partial<Record<Size, Try>>>;
}
