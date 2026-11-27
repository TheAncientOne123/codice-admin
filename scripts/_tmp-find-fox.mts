// Temporal: quita el enlace roto a /CrSaSo/familias/La%20Familia%20Fox (mismo arreglo que authorsite2@60f09e6).
import {createClient} from '@supabase/supabase-js';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {auth: {persistSession: false}});
const ID = '67d02f6d-0df5-43fb-8910-60b7aa6e37d4';
const fix = (s: string) =>
  s
    .replace(/<Link to="\/CrSaSo\/familias\/La%20Familia%20Fox">([^<]*)<\/Link>/g, '$1')
    .replace(/\[([^\]]*)\]\(\/CrSaSo\/familias\/La(?:%20| )Familia(?:%20| )Fox\)/g, '$1');
const {data: a, error} = await db.from('articles').select('body, published').eq('id', ID).single();
if (error) throw error;
const body = fix(a.body);
const published = {...a.published, body: fix(a.published.body), mdx: fix(a.published.mdx)};
const left = /familias\/La(%20| )Familia/.test(body + published.body + published.mdx);
console.log('cambios:', body !== a.body, published.mdx !== a.published.mdx, '¿queda alguno?:', left);
if (left) process.exit(1);
const now = new Date().toISOString();
const {error: e2} = await db.from('articles').update({body, published, published_at: now}).eq('id', ID);
if (e2) throw e2;
console.log('Actualizado.');
