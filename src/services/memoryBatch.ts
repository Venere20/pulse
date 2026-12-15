export const MAX_MEMORY_PHOTOS = 10;

/** Bound parallel decodes. Settle both uploads before rolling back their files. */
export async function uploadMemoryBatch<T>(assets: T[], upload: (asset: T) => Promise<string>, remove: (url: string) => Promise<unknown>, active: () => boolean) {
  if (assets.length > MAX_MEMORY_PHOTOS) throw new Error("Massimo 10 foto");
  const urls: string[] = [];
  try {
    for (let i = 0; i < assets.length; i += 2) {
      if (!active()) throw new Error('Caricamento annullato');
      const batch = await Promise.allSettled(assets.slice(i, i + 2).map(async asset => upload(asset)));
      for (const result of batch) if (result.status === 'fulfilled') urls.push(result.value);
      for (const result of batch) if (result.status === 'rejected') throw result.reason;
    }
    if (!active()) throw new Error('Caricamento annullato');
    return urls;
  } catch (error) {
    await Promise.allSettled(urls.map(async url => remove(url)));
    throw error;
  }
}

export function movePhoto(photos: string[], from: number, step: -1 | 1) {
  const to = from + step;
  if (from < 0 || from >= photos.length || to < 0 || to >= photos.length) return photos;
  const next = photos.slice();
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
