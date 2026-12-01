import {notFound} from 'next/navigation';
import {Suspense} from 'react';
import {Skeleton} from '@/components/page-header';
import {requireAdmin} from '@/lib/auth';
import type {Article} from '@/lib/content/types';
import type {EditorData} from '@/components/editor/editor-data';
import {contentOf, resolveContentLinks} from '@/lib/data/articles';
import {linkTargets, loadContentContext} from '@/lib/data/content-context';
import {ArticleEditor} from './article-editor';

export const metadata = {title: 'Editar artículo'};

export default function EditArticlePage({params}: PageProps<'/articulos/[id]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh]" />}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({params}: {params: PageProps<'/articulos/[id]'>['params']}) {
  const {id} = await params;
  const {supabase} = await requireAdmin();
  const {data} = await supabase.from('articles').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const article = data as Article;

  const [ctx, {data: books}, {data: boxes}, {data: outLinks}, {data: inLinks}, {data: revisions}] = await Promise.all([
    loadContentContext(supabase),
    supabase
      .from('books')
      .select('key, label, color, cover, published, universe_id, article_id, tagline, synopsis')
      .order('sort_order'),
    // Ficha y descripción de todos: sugerencias de etiquetas + vista previa en los componentes.
    supabase.from('articles').select('id, description, infobox'),
    supabase.from('article_links').select('to_id').eq('from_id', id).eq('scope', 'draft'),
    supabase.from('article_links').select('from_id').eq('to_id', id).eq('scope', 'draft'),
    supabase.from('article_revisions').select('id, note, created_at').eq('article_id', id).order('created_at', {ascending: false}).limit(15),
  ]);

  const labelCount = new Map<string, number>();
  for (const b of boxes ?? []) for (const r of (b.infobox as Article['infobox'])?.rows ?? []) labelCount.set(r.label, (labelCount.get(r.label) ?? 0) + 1);
  const labelSuggestions = [...labelCount.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l);

  // Datos para los editores de componentes (Artículo destacado, Miembros de familia, libros…).
  const extra = new Map((boxes ?? []).map((b) => [b.id as string, b]));
  const imageOf = (box: Article['infobox']) => box?.images?.[0]?.src ?? box?.image?.src ?? null;
  const statusById = new Map(ctx.articles.map((x) => [x.id, x.status]));
  const editorData: EditorData = {
    universeId: article.universe_id,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? '',
    universes: ctx.universes.map((u) => ({id: u.id, label: u.label, pluginId: u.plugin_id, routeBase: u.route_base})),
    categories: ctx.categories.map((c) => ({universeId: c.universe_id, slug: c.slug, label: c.label})),
    articles: linkTargets(ctx).map((t) => {
      const ref = ctx.articles.find((x) => x.id === t.id)!;
      const cat = ref.category_id ? ctx.cById.get(ref.category_id) : null;
      const fmId = typeof ref.frontmatter?.id === 'string' ? ref.frontmatter.id : ref.slug;
      const e = extra.get(t.id);
      return {
        ...t,
        universeId: ref.universe_id,
        categorySlug: cat?.slug ?? null,
        docId: [cat?.slug, fmId].filter(Boolean).join('/'),
        image: imageOf(e?.infobox as Article['infobox']),
        description: (e?.description as string | null) ?? null,
      };
    }),
    books: (books ?? []).map((b) => ({
      key: b.key,
      label: b.label,
      color: b.color,
      cover: b.cover,
      published: b.published,
      universeId: b.universe_id,
      hasPublishedArticle: !!b.article_id && statusById.get(b.article_id) === 'publicado',
      tagline: b.tagline,
      synopsis: b.synopsis,
    })),
  };

  // Problemas de enlaces del borrador al abrir (luego se actualizan en cada guardado).
  const linkCheck = resolveContentLinks(contentOf(article), ctx, article.id);

  const byId = new Map(ctx.articles.map((a) => [a.id, a]));
  const ref = (aid: string) => {
    const a = byId.get(aid);
    return a ? {id: a.id, title: a.title, status: a.status} : null;
  };

  return (
    <ArticleEditor
      // Si el servidor cambia el artículo (publicar, restaurar, renombrar) el editor se reinicia con esos datos.
      key={article.updated_at}
      article={article}
      route={ctx.routeOf(article)}
      universeLabel={ctx.uById.get(article.universe_id)?.label ?? ''}
      categories={ctx.categories.filter((c) => c.universe_id === article.universe_id).map((c) => ({id: c.id, label: c.label, slug: c.slug}))}
      targets={linkTargets(ctx)}
      books={books ?? []}
      labelSuggestions={labelSuggestions}
      outgoing={(outLinks ?? []).map((l) => ref(l.to_id)).filter((x) => x !== null)}
      incoming={(inLinks ?? []).map((l) => ref(l.from_id)).filter((x) => x !== null)}
      revisions={revisions ?? []}
      editorData={editorData}
      initialBroken={linkCheck.broken}
      initialUnpublished={linkCheck.unpublished}
      siteUrl={process.env.NEXT_PUBLIC_SITE_URL ?? ''}
    />
  );
}
