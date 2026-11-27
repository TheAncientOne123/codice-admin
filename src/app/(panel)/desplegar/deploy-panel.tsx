'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect, useState, useTransition} from 'react';
import type {LinkIssue} from '@/lib/data/articles';
import type {DeployRow} from '@/lib/data/changes';
import {refreshDeploys, requestDeploy} from './actions';

const STATUS = {
  solicitado: {label: 'Solicitado', cls: 'border-line text-muted'},
  en_curso: {label: 'En curso', cls: 'border-accent/60 text-accent'},
  exito: {label: 'Publicado', cls: 'border-ok/50 text-ok'},
  error: {label: 'Error', cls: 'border-danger/50 text-danger'},
} as const;

function safeDecode(u: string) {
  try {
    return decodeURI(u);
  } catch {
    return u;
  }
}

/** Revisión previa: enlaces que en el sitio se verán como texto (no rompen el despliegue). */
function LinkIssuesCard({issues}: {issues: LinkIssue[]}) {
  const total = issues.reduce((n, i) => n + i.broken.length + i.unpublished.length, 0);
  return (
    <section className="card p-5 lg:col-start-1">
      <h2 className="mb-1 font-bold">
        Revisión de enlaces{' '}
        <span className={`font-normal ${total ? 'text-warn' : 'text-muted'}`}>
          ({total ? `${total} en ${issues.length} artículo(s)` : 'todo bien'})
        </span>
      </h2>
      {total ? (
        <>
          <p className="mb-3 text-sm text-muted">
            Estos enlaces de artículos publicados apuntan a páginas que no estarán en el sitio. No impiden desplegar: se
            mostrarán como texto normal hasta que corrijas la ruta o publiques el destino.
          </p>
          <ul className="divide-y divide-line text-sm">
            {issues.map((i) => (
              <li key={i.id} className="py-2">
                <details>
                  <summary className="cursor-pointer">
                    <Link href={`/articulos/${i.id}`} className="font-semibold hover:text-accent">
                      {i.title}
                    </Link>{' '}
                    <span className="text-xs text-muted">({i.broken.length + i.unpublished.length})</span>
                  </summary>
                  <ul className="mt-2 space-y-1 pl-4 text-xs">
                    {i.broken.map((u) => (
                      <li key={u} className="break-all">
                        <span className="chip mr-2 border-danger/50 text-danger">no existe</span>
                        <span className="font-mono">{safeDecode(u)}</span>
                      </li>
                    ))}
                    {i.unpublished.map((u) => (
                      <li key={u.id}>
                        <span className="chip mr-2 border-warn/50 text-warn">{u.reason}</span>
                        <Link href={`/articulos/${u.id}`} className="hover:text-accent">
                          {u.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">Todos los enlaces de lo publicado apuntan a páginas que existen.</p>
      )}
    </section>
  );
}

export function DeployPanel({
  pending,
  deploys,
  configured,
  siteUrl,
  linkIssues,
}: {
  pending: {id: number; kind: string; label: string; created_at: string}[];
  deploys: DeployRow[];
  configured: boolean;
  siteUrl: string;
  linkIssues: LinkIssue[];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [busy, start] = useTransition();
  const active = deploys.some((d) => d.status === 'solicitado' || d.status === 'en_curso');

  // Mientras hay un despliegue activo, consultar GitHub cada 10 s.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(async () => {
      const r = await refreshDeploys();
      router.refresh();
      if (!r.active) clearInterval(t);
    }, 10_000);
    return () => clearInterval(t);
  }, [active, router]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">
            Cambios pendientes <span className="font-normal text-muted">({pending.length})</span>
          </h2>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!configured || busy || active}
            onClick={() =>
              start(async () => {
                const r = await requestDeploy();
                setMsg(r.ok ? {ok: true, text: r.message} : {ok: false, text: r.error});
                router.refresh();
              })
            }
          >
            {active ? 'Desplegando…' : pending.length ? 'Desplegar ahora' : 'Redesplegar'}
          </button>
        </div>
        {!configured ? (
          <p className="mb-3 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm">
            Falta configurar <code>GITHUB_TOKEN</code> para poder desplegar desde aquí.
          </p>
        ) : null}
        {msg ? <p className={`mb-3 text-sm ${msg.ok ? 'text-ok' : 'text-danger'}`}>{msg.text}</p> : null}
        {pending.length ? (
          <ul className="divide-y divide-line text-sm">
            {pending.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="chip mr-2 text-muted">{c.kind}</span>
                  {c.label}
                </span>
                <time className="shrink-0 text-xs text-muted">{new Date(c.created_at).toLocaleString('es')}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No hay cambios desde el último despliegue: El Códice está al día.</p>
        )}
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-bold">Historial</h2>
        {deploys.length ? (
          <ul className="space-y-3 text-sm">
            {deploys.map((d) => (
              <li key={d.id} className="border-b border-line pb-3 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`chip ${STATUS[d.status].cls}`}>{STATUS[d.status].label}</span>
                  <time className="text-xs text-muted">{new Date(d.requested_at).toLocaleString('es')}</time>
                </div>
                {d.summary ? <p className="mt-1 line-clamp-3 whitespace-pre-line text-xs text-muted">{d.summary}</p> : null}
                <div className="mt-1 flex gap-3 text-xs">
                  {d.github_run_url ? (
                    <a href={d.github_run_url} target="_blank" rel="noreferrer" className="text-accent">
                      Ver en GitHub ↗
                    </a>
                  ) : null}
                  {d.status === 'exito' && siteUrl ? (
                    <a href={siteUrl} target="_blank" rel="noreferrer" className="text-accent">
                      Abrir El Códice ↗
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Aún no hay despliegues.</p>
        )}
      </section>

      <LinkIssuesCard issues={linkIssues} />
    </div>
  );
}
