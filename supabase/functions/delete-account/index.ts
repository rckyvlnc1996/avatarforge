// Supabase Edge Function: POST /functions/v1/delete-account
// Deletes the signed-in user's cloud files, then the user (all rows cascade). Uses the service role, which only
// exists here on the server (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided automatically by Supabase).

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleDeleteAccount, type DeleteAccountDeps } from '../_shared/deleteAccount.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const deps: DeleteAccountDeps = {
  async verifyUser(token) {
    const { data, error } = await supabase.auth.getUser(token);
    return error || !data.user ? null : data.user.id;
  },
  async listFolder(path) {
    const all: { name: string; isFolder: boolean }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage.from('assets').list(path, { limit: 1000, offset });
      if (error) throw error;
      // Storage reports folders as entries without an id.
      all.push(...data.map((e) => ({ name: e.name, isFolder: e.id === null })));
      if (data.length < 1000) return all;
    }
  },
  async removeFiles(paths) {
    const { error } = await supabase.storage.from('assets').remove(paths);
    if (error) throw error;
  },
  async deleteUser(userId) {
    const { error } = await supabase.auth.admin.deleteUser(userId);
    if (error) throw error;
  },
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const result = await handleDeleteAccount(
    { method: req.method, headers: { authorization: req.headers.get('authorization') ?? undefined } },
    deps,
  );
  if (result.status === 500) console.error('delete-account failed');
  return new Response(JSON.stringify(result.body), { status: result.status, headers: { ...cors, 'content-type': 'application/json' } });
});
