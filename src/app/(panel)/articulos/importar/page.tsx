import {Suspense} from 'react';
import {PageHeader, Skeleton} from '@/components/page-header';
import {requireAdmin} from '@/lib/auth';
import {ImportForm} from './import-form';

export const metadata = {title: 'Importar MDX'};

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="Importar archivos MDX"
        description="Sube tus .mdx o .md: se convierten al formato del editor (ficha, enlaces, frontmatter) y se guardan como borradores."
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  const {supabase} = await requireAdmin();
  const [{data: universes}, {data: categories}] = await Promise.all([
    supabase.from('universes').select('id, label').order('sort_order'),
    supabase.from('categories').select('id, label, slug, universe_id').order('sort_order'),
  ]);
  return <ImportForm universes={universes ?? []} categories={categories ?? []} />;
}
