import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Metodo non consentito' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Accesso richiesto' }, 401);
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !key) return json({ error: 'Servizio non disponibile' }, 503);
  const user = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const identity = await user.auth.getUser();
  if (identity.error || !identity.data.user) return json({ error: 'Sessione scaduta' }, 401);
  let input: { capsule_id?: unknown; unlock_manual?: unknown };
  try { input = await req.json(); } catch { return json({ error: 'Richiesta non valida' }, 400); }
  if (!input || typeof input.capsule_id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.capsule_id)) return json({ error: 'Capsula non valida' }, 400);
  const args = { p_id: input.capsule_id, p_unlock_manual: input.unlock_manual === true };
  try {
    const prepared = await user.rpc('temporary_capsule_paths', args);
    if (prepared.error) return json({ error: prepared.error.message }, 409);
    const paths = prepared.data as string[];
    // Generate URLs before consumption: signing failures leave the capsule intact.
    const photoUrls: Record<string, string> = {};
    if (paths.length) {
      const admin = createClient(url, key, { auth: { persistSession: false } });
      const signed = await admin.storage.from('capsules').createSignedUrls(paths, 3600);
      if (signed.error || !signed.data || signed.data.length !== paths.length || signed.data.some(item => item.error || !item.signedUrl)) {
        return json({ error: 'Impossibile preparare le foto. La capsula non è stata aperta.' }, 503);
      }
      for (const item of signed.data) { if (item.path) photoUrls[item.path] = item.signedUrl; }
      if (paths.some(path => !photoUrls[path])) return json({ error: 'Foto non disponibili. Riprova.' }, 503);
    }
    // The user's identity is retained; the RPC checks ownership and locks the row.
    const result = await user.rpc('consume_temporary_capsule', { ...args, p_expected_paths: paths });
    if (result.error) return json({ error: result.error.message }, 409);
    return json({ ...result.data, photo_urls: photoUrls });
  } catch {
    return json({ error: "Apertura non verificata. Aggiorna l'elenco: una capsula temporanea già aperta non può essere recuperata." }, 503);
  }
});
