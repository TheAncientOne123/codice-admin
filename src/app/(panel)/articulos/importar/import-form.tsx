'use client';

import Link from 'next/link';
import {useRef, useState} from 'react';
import {importMdxFile, relinkImported, type ImportFileResult, type ImportMode} from './actions';

type Picked = {key: string; file: File; folder: string};
type Row = Picked & {result?: ImportFileResult; broken?: string[]};

const ACCEPT = /\.mdx?$/i;

/**
 * Carpeta que contiene al archivo ('' si no viene de una carpeta). El servidor decide si es
 * una categoría o la carpeta del propio universo (→ raíz).
 */
function folderOf(file: File): string {
  const rel = (file as File & {webkitRelativePath?: string}).webkitRelativePath ?? '';
  const parts = rel.split('/').filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : '';
}

export function ImportForm({
  universes,
  categories,
}: {
  universes: {id: string; label: string}[];
  categories: {id: string; label: string; slug: string; universe_id: string}[];
}) {
  const [universe, setUniverse] = useState(universes[0]?.id ?? '');
  const [category, setCategory] = useState('');
  const [mode, setMode] = useState<ImportMode>('omitir');
  const [createCategories, setCreateCategories] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const filesRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  const done = rows.length > 0 && rows.every((r) => r.result);
  const hasFolders = rows.some((r) => r.folder);

  function addFiles(list: FileList | File[]) {
    const picked = [...list]
      .filter((f) => ACCEPT.test(f.name))
      .map((file) => {
        const folder = folderOf(file);
        return {key: `${folder}/${file.name}`, file, folder};
      });
    if (picked.some((p) => p.folder)) setCategory('auto');
    setRows((prev) => {
      const base = prev.every((r) => r.result) ? [] : prev; // tras un lote terminado, empieza de cero
      const seen = new Set(base.map((r) => r.key));
      return [...base, ...picked.filter((p) => !seen.has(p.key))];
    });
  }

  async function run() {
    setRunning(true);
    setProgress(0);
    const next: Row[] = rows.map((r) => ({...r, result: undefined, broken: undefined}));
    const ids: string[] = [];
    for (let i = 0; i < next.length; i++) {
      const r = next[i];
      let result: ImportFileResult;
      try {
        result = await importMdxFile({
          universeId: universe,
          categoryId: category,
          folder: category === 'auto' ? r.folder : '',
          fileName: r.file.name,
          text: await r.file.text(),
          mode,
          createCategories,
        });
      } catch (e) {
        result = {ok: false, error: e instanceof Error ? e.message : 'Error inesperado'};
      }
      next[i] = {...r, result};
      if (result.ok && result.action !== 'omitido') ids.push(result.id);
      setRows([...next]);
      setProgress(i + 1);
    }
    try {
      const broken = await relinkImported(ids);
      setRows(next.map((r) => (r.result?.ok && broken[r.result.id] ? {...r, broken: broken[r.result.id]} : r)));
    } catch {
      /* los enlaces se recalculan igualmente al guardar cada artículo */
    }
    setRunning(false);
  }

  const counts = {
    creado: rows.filter((r) => r.result?.ok && r.result.action === 'creado').length,
    sobrescrito: rows.filter((r) => r.result?.ok && r.result.action === 'sobrescrito').length,
    omitido: rows.filter((r) => r.result?.ok && r.result.action === 'omitido').length,
    error: rows.filter((r) => r.result && !r.result.ok).length,
  };

  return (
    <div className="space-y-6">
      <div className="card space-y-4 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="universe">
              Universo
            </label>
            <select
              id="universe"
              className="input"
              value={universe}
              disabled={running}
              onChange={(e) => {
                setUniverse(e.target.value);
                if (category !== 'auto') setCategory('');
              }}
            >
              {universes.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="category">
              Categoría
            </label>
            <select id="category" className="input" value={category} disabled={running} onChange={(e) => setCategory(e.target.value)}>
              <option value="auto">Según la carpeta de cada archivo</option>
              <option value="">(Raíz del universo)</option>
              {categories
                .filter((c) => c.universe_id === universe)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
            </select>
            {category === 'auto' ? (
              <label className="mt-2 flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={createCategories} disabled={running} onChange={(e) => setCreateCategories(e.target.checked)} />
                Crear las categorías que no existan
              </label>
            ) : null}
          </div>
        </div>

        <fieldset>
          <legend className="label">Si ya existe un artículo con el mismo nombre</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === 'omitir'} disabled={running} onChange={() => setMode('omitir')} />
              Omitirlo
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="mode" checked={mode === 'sobrescribir'} disabled={running} onChange={() => setMode('sobrescribir')} />
              Reemplazar su borrador <span className="text-muted">(lo publicado no cambia hasta que publiques)</span>
            </label>
          </div>
        </fieldset>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!running) addFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${dragging ? 'border-accent bg-accent/5' : 'border-line'}`}
        >
          <p className="text-sm">Arrastra aquí tus archivos .mdx / .md</p>
          <p className="mt-1 text-xs text-muted">
            o elige una carpeta: la carpeta de cada archivo se usa como categoría (p. ej. <code>personajes/Anya.mdx</code>); los que estén
            en la carpeta del universo van a la raíz.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn" disabled={running} onClick={() => filesRef.current?.click()}>
              Elegir archivos
            </button>
            <button type="button" className="btn" disabled={running} onClick={() => dirRef.current?.click()}>
              Elegir carpeta
            </button>
          </div>
          <input
            ref={filesRef}
            type="file"
            accept=".mdx,.md"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={dirRef}
            type="file"
            multiple
            hidden
            // Atributo no estándar pero soportado por todos los navegadores actuales.
            {...({webkitdirectory: ''} as Record<string, string>)}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {category === 'auto' && rows.length > 0 && !hasFolders ? (
          <p className="text-xs text-warn">Los archivos no vienen de una carpeta: se importarán en la raíz del universo.</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary" disabled={running || !rows.length || done || !universe} onClick={run}>
            {running ? `Importando ${progress}/${rows.length}…` : `Importar ${rows.length || ''} archivo${rows.length === 1 ? '' : 's'}`}
          </button>
          {rows.length && !running ? (
            <button type="button" className="btn btn-ghost" onClick={() => setRows([])}>
              Limpiar lista
            </button>
          ) : null}
          {done && !running ? (
            <p className="text-sm text-muted">
              {counts.creado} creados · {counts.sobrescrito} reemplazados · {counts.omitido} omitidos · {counts.error} con error
            </p>
          ) : null}
        </div>
      </div>

      {rows.length ? (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-2">Archivo</th>
                <th className="px-4 py-2">Carpeta</th>
                <th className="px-4 py-2">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-line align-top">
                  <td className="px-4 py-2 font-mono text-xs">{r.file.name}</td>
                  <td className="px-4 py-2 text-xs text-muted">{r.folder || '—'}</td>
                  <td className="px-4 py-2">
                    <ResultCell row={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function ResultCell({row}: {row: Row}) {
  const r = row.result;
  if (!r) return <span className="text-xs text-muted">Pendiente</span>;
  if (!r.ok) return <span className="text-xs text-danger">{r.error}</span>;
  const tone = r.action === 'omitido' ? 'text-muted' : 'text-ok';
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${tone}`}>{r.action}</span>
        <Link href={`/articulos/${r.id}`} className="font-medium hover:underline">
          {r.title}
        </Link>
      </div>
      {r.warnings.length ? (
        <ul className="list-disc pl-5 text-xs text-warn">
          {r.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : null}
      {row.broken?.length ? (
        <p className="text-xs text-warn">
          Enlaces rotos: {row.broken.map((b) => <code key={b} className="mr-1">{b}</code>)}
        </p>
      ) : null}
    </div>
  );
}
