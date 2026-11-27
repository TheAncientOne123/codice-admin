'use server';

import {revalidatePath} from 'next/cache';
import {requireAdmin} from '@/lib/auth';
import {importMdx} from '@/lib/content/import-mdx';
import {replaceLinks, resolveContentLinks} from '@/lib/data/articles';
import {loadContentContext} from '@/lib/data/content-context';

export type ImportMode = 'omitir' | 'sobrescribir';

export type ImportFileInput = {
  universeId: string;
  /** id de categoría, '' = raíz del universo, 'auto' = según la carpeta del archivo. */
  categoryId: string;
  /** Carpeta inmediata del archivo (solo con categoryId = 'auto'); '' si está en la raíz. */
  folder: string;
  fileName: string;
  text: string;
  mode: ImportMode;
  createCategories: boolean;
};

export type ImportFileResult =
  | {ok: true; id: string; title: string; action: 'creado' | 'sobrescrito'; warnings: string[]}
  | {ok: true; action: 'omitido'; id: string; title: string; warnings: string[]}
  | {ok: false; error: string};

const SLUG_RE = /^[^/\\?#%<>"|*:]+$/;
const MAX_CHARS = 900_000; // por debajo del límite de 1 MB de las Server Actions

const prettify = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ');

/**
 * Importa un único archivo .mdx/.md como borrador. El cliente llama una vez por archivo
 * (así no se topa con el límite de tamaño y puede mostrar progreso) y al final `relinkImported`.
 */
export async function importMdxFile(input: ImportFileInput): Promise<ImportFileResult> {
  const {supabase} = await requireAdmin();
  const {universeId, fileName, text, mode} = input;
  if (!universeId) return {ok: false, error: 'Elige un universo.'};
  if (!/\.mdx?$/i.test(fileName)) return {ok: false, error: 'Solo se aceptan archivos .mdx o .md.'};
  if (text.length > MAX_CHARS) return {ok: false, error: 'El archivo es demasiado grande.'};

  const slug = fileName.replace(/\.mdx?$/i, '').trim().replace(/\s+/g, ' ');
  if (!slug || !SLUG_RE.test(slug)) return {ok: false, error: 'El nombre de archivo tiene caracteres no permitidos (/ \\ ? # % < > " | * :).'};

  // ── Categoría ──
  let categoryId: string | null = input.categoryId && input.categoryId !== 'auto' ? input.categoryId : null;
  if (input.categoryId === 'auto' && input.folder) {
    const folder = input.folder.trim();
    const [{data: cats}, {data: u}] = await Promise.all([
      supabase.from('categories').select('id, slug, label, sort_order').eq('universe_id', universeId),
      supabase.from('universes').select('route_base, docs_dir, plugin_id, label').eq('id', universeId).single(),
    ]);
    const lc = folder.toLowerCase();
    const match = (cats ?? []).find((c) => c.slug.toLowerCase() === lc || c.label.toLowerCase() === lc);
    const isUniverseDir = !!u && [u.route_base, u.docs_dir, u.plugin_id, u.label].some((x) => String(x).toLowerCase() === lc);
    if (match) categoryId = match.id;
    else if (isUniverseDir) categoryId = null;
    else if (input.createCategories) {
      const sort = Math.max(-1, ...(cats ?? []).map((c) => c.sort_order as number)) + 1;
      const {data: created, error} = await supabase
        .from('categories')
        .insert({universe_id: universeId, slug: folder, label: prettify(folder), sort_order: sort})
        .select('id')
        .single();
      if (error || !created) {
        // Otro archivo de la misma carpeta pudo crearla en paralelo.
        const {data: again} = await supabase.from('categories').select('id').eq('universe_id', universeId).eq('slug', folder).maybeSingle();
        if (!again) return {ok: false, error: `No se pudo crear la categoría «${folder}»: ${error?.message ?? ''}`};
        categoryId = again.id;
      } else categoryId = created.id;
    } else return {ok: false, error: `No existe la categoría «${folder}» en este universo.`};
  }

  // ── Conversión ──
  let res;
  try {
    res = importMdx(text, slug);
  } catch (e) {
    return {ok: false, error: `No se pudo leer el MDX: ${e instanceof Error ? e.message : String(e)}`};
  }
  const {content, warnings} = res;
  const row = {
    title: content.title,
    description: content.description,
    frontmatter: content.frontmatter,
    infobox: content.infobox,
    body: content.body,
  };

  // ── ¿Ya existe? ──
  let q = supabase.from('articles').select('id, title').eq('universe_id', universeId).eq('slug', slug);
  q = categoryId ? q.eq('category_id', categoryId) : q.is('category_id', null);
  const {data: existing} = await q.maybeSingle();

  if (existing) {
    if (mode === 'omitir') return {ok: true, action: 'omitido', id: existing.id, title: existing.title, warnings: ['ya existía un artículo con ese nombre']};
    // Solo se reemplaza el borrador: lo publicado sigue intacto hasta que vuelvas a publicar.
    const {error} = await supabase.from('articles').update(row).eq('id', existing.id);
    if (error) return {ok: false, error: error.message};
    return {ok: true, action: 'sobrescrito', id: existing.id, title: content.title, warnings};
  }

  const {data, error} = await supabase
    .from('articles')
    .insert({
      universe_id: universeId,
      category_id: categoryId,
      slug,
      ...row,
      status: 'borrador',
      is_landing: slug === 'index',
    })
    .select('id')
    .single();
  if (error || !data) {
    return {ok: false, error: error?.code === '23505' ? 'Ya existe un artículo con ese nombre en esa categoría.' : error?.message ?? 'Error al crear.'};
  }
  return {ok: true, action: 'creado', id: data.id, title: content.title, warnings};
}

/**
 * Recalcula los enlaces (borrador) de los artículos importados una vez que todos existen,
 * para que los enlaces entre archivos del mismo lote resuelvan. Devuelve los rotos por id.
 */
export async function relinkImported(ids: string[]): Promise<Record<string, string[]>> {
  const {supabase} = await requireAdmin();
  if (!ids.length) return {};
  const ctx = await loadContentContext(supabase);
  const {data} = await supabase.from('articles').select('id, body, infobox').in('id', ids);
  const brokenById: Record<string, string[]> = {};
  for (const a of data ?? []) {
    const {ids: to, broken} = resolveContentLinks(a, ctx, a.id);
    await replaceLinks(supabase, a.id, to, 'draft');
    if (broken.length) brokenById[a.id] = broken;
  }
  revalidatePath('/articulos');
  return brokenById;
}
