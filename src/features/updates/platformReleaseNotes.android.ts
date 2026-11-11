import type { ReleaseNote } from './releaseNotes';
// This personal setting has no announcement or entry in the update archive.
export const platformReleaseNotes = (releases: readonly ReleaseNote[]) => releases;
// Retiring the entry must not make an already acknowledged update look unknown.
// Use its fixed predecessor so later, unrelated updates remain visible normally.
export const normalizeReleaseSeenId = (seenId: string | null) =>
  seenId === '2026-11-02-personal-pause-android' ? '2026-10-31-lavagna-diario-aliscafo' : seenId;
