// One-off before rollout. Requires Node 22.13+ and a signed-in couple member.
// No service-role key. Dry run by default. Never modify or remove a gallery file.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { meetingPhotoPath } from '../src/services/memoryPhotoPaths.ts';

const { EXPO_PUBLIC_SUPABASE_URL: origin, EXPO_PUBLIC_SUPABASE_ANON_KEY: key, PULSE_MEMBER_JWT: jwt } = process.env;
if (!origin || !key || !jwt) throw Error('Configurazione o sessione mancante');
const db = createClient(origin, key, {
  global: { headers: { Authorization: 'Bearer ' + jwt } },
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const { data: user, error } = await db.auth.getUser(jwt);
if (error || !user.user) throw Error('Sessione non valida');
const apply = process.argv.includes('--apply');
const fields = 'id,cover_source,cover_storage_path,cover_photo_settings,memory_photos,memory_photo_settings';
const { data: visits, error: readError } = await db.from('visits').select(fields);
if (readError) throw readError;
let count = 0;
for (const v of visits) {
  const ref = v.memory_photos?.[0];
  if (!ref || (v.cover_source !== null && v.cover_source !== 'personal')) continue;
  const source = meetingPhotoPath(ref, origin);
  const digest = createHash('sha256').update(ref).digest('hex').slice(0, 24);
  const prefix = v.id + '/legacy-' + digest + '.';
  const crop = v.memory_photo_settings?.[ref];
  const resume = v.cover_source === 'personal' && v.cover_storage_path?.startsWith(prefix) && crop && !v.cover_photo_settings;
  if (v.cover_source !== null && !resume) continue;
  if (!source?.startsWith(v.id + '/')) throw Error('Percorso foto non valido');
  count++;
  if (!apply) continue;
  let path = v.cover_storage_path;
  if (!resume) {
    const { data: photo, error: downloadError } = await db.storage.from('meetings').download(source);
    if (downloadError) throw downloadError;
    const ext = new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]).get(photo.type);
    if (!ext || !photo.size || photo.size > 8388608) throw Error('Formato o dimensione non validi');
    path = prefix + ext;
    const bucket = db.storage.from('visit-covers');
    const { error: uploadError } = await bucket.upload(path, photo, { contentType: photo.type, upsert: false });
    if (uploadError) {
      // A retry can reuse a previous upload only after a byte-for-byte comparison.
      const existing = await bucket.download(path);
      if (existing.error || !Buffer.from(await existing.data.arrayBuffer()).equals(Buffer.from(await photo.arrayBuffer()))) throw uploadError;
    }
    const result = await db.from('visits').update({ cover_source: 'personal', cover_storage_path: path,
      cover_remote_url: null, cover_attribution: null }).eq('id', v.id).is('cover_source', null)
      .eq('memory_photos->>0', ref).select('id').single();
    if (result.error) throw result.error;
  }
  // The cover-change trigger clears its layout. Restore the crop in a guarded second write.
  if (crop) {
    const result = await db.from('visits').update({ cover_photo_settings: crop }).eq('id', v.id)
      .eq('cover_storage_path', path).is('cover_photo_settings', null).select('id').single();
    if (result.error) throw result.error;
  }
}
console.log(apply ? 'Copertine conservate' : 'Copertine da conservare', count);
