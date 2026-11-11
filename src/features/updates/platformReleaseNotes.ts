import type { ReleaseNote } from './releaseNotes';
export const platformReleaseNotes = (releases: readonly ReleaseNote[]) => releases;
export const normalizeReleaseSeenId = (seenId: string | null) => seenId;
