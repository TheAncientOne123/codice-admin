'use client';

/**
 * Editores propios de los componentes de El Códice dentro del editor visual.
 * Escriben exactamente las mismas props que antes (docId, pluginId, members…): el MDX
 * resultante no cambia, solo la forma de editarlo. «Código» abre el formulario genérico.
 */
import {GenericJsxEditor, type JsxEditorProps, useLexicalNodeRemove, useMdastNodeUpdater} from '@mdxeditor/editor';
import {parseExpressionAt} from 'acorn';
import type {MdxJsxAttribute, MdxJsxExpressionAttribute} from 'mdast-util-mdx-jsx';
import {type ReactNode, useMemo, useState} from 'react';
import {type EditorArticle, type EditorBook, useUniverseHelpers} from './editor-data';
import {LinkPicker} from './link-picker';

// ─────────────────────────── Atributos JSX ───────────────────────────

type AttrValue = string | {expression: string} | undefined;

function readAttr(node: JsxEditorProps['mdastNode'], name: string): string | undefined {
  const a = node.attributes.find((x): x is MdxJsxAttribute => x.type === 'mdxJsxAttribute' && x.name === name);
  if (!a || a.value == null) return undefined;
  return typeof a.value === 'string' ? a.value : a.value.value;
}

/** Cadenas literales de una expresión como `['a', "b"]` (respeta apóstrofos dentro de comillas dobles). */
function stringsOf(expr: string | undefined): string[] {
  if (!expr) return [];
  const out: string[] = [];
  const re = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(expr))) out.push(m[2].replace(/\\(.)/g, '$1'));
  return out;
}

function useAttrs(props: JsxEditorProps) {
  const update = useMdastNodeUpdater<JsxEditorProps['mdastNode']>();
  const get = (name: string) => readAttr(props.mdastNode, name);
  const set = (patch: Record<string, AttrValue>) => {
    const keep = props.mdastNode.attributes.filter(
      (a): a is MdxJsxAttribute | MdxJsxExpressionAttribute => a.type !== 'mdxJsxAttribute' || !(a.name in patch),
    );
    const added: MdxJsxAttribute[] = [];
    for (const [name, v] of Object.entries(patch)) {
      if (v === undefined || v === '') continue;
      added.push({
        type: 'mdxJsxAttribute',
        name,
        value: typeof v === 'string' ? v : {type: 'mdxJsxAttributeValueExpression', value: v.expression},
      });
    }
    // Conserva el orden original de los atributos que ya existían.
    const order = props.mdastNode.attributes.map((a) => (a.type === 'mdxJsxAttribute' ? a.name : ''));
    const merged = [...keep, ...added].sort((x, y) => {
      const ix = x.type === 'mdxJsxAttribute' ? order.indexOf(x.name) : -1;
      const iy = y.type === 'mdxJsxAttribute' ? order.indexOf(y.name) : -1;
      return (ix === -1 ? 999 : ix) - (iy === -1 ? 999 : iy);
    });
    update({attributes: merged});
  };
  return {get, set};
}

// ─────────────────────────── Piezas comunes ───────────────────────────

function Card({
  title,
  help,
  props,
  children,
}: {
  title: string;
  help: ReactNode;
  props: JsxEditorProps;
  children?: ReactNode;
}) {
  const remove = useLexicalNodeRemove();
  const [code, setCode] = useState(false);
  return (
    <div className="codice-jsx not-prose my-3 rounded-xl border border-line bg-surface-2 p-3 text-sm" contentEditable={false}>
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{title}</p>
          <p className="text-xs text-muted">{help}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" className="btn btn-ghost px-2 py-1 text-xs" onClick={() => setCode((c) => !c)} title="Ver y editar las propiedades tal cual">
            {code ? 'Formulario' : 'Código'}
          </button>
          <button type="button" className="btn btn-ghost px-2 py-1 text-xs text-danger" onClick={remove} title="Quitar componente">
            Quitar
          </button>
        </div>
      </div>
      {code ? <GenericJsxEditor {...props} /> : children}
    </div>
  );
}

function Field({label, hint, children}: {label: string; hint?: string; children: ReactNode}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

/** Texto que se guarda al salir del campo (escribir en el nodo en cada tecla mueve el cursor). */
function TextInput({
  value,
  onCommit,
  placeholder,
  className = 'input w-full',
  maxLength,
  label,
  title,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  className?: string;
  maxLength?: number;
  label?: string;
  title?: string;
}) {
  const [v, setV] = useState(value);
  // Si el valor cambia desde fuera (deshacer, modo código), se adopta (patrón de estado derivado de React).
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  return (
    <input
      className={className}
      value={v}
      placeholder={placeholder}
      maxLength={maxLength}
      aria-label={label}
      title={title}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v.trim())}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function TextArea({value, onCommit, placeholder}: {value: string; onCommit: (v: string) => void; placeholder?: string}) {
  const [v, setV] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setV(value);
  }
  return (
    <textarea
      className="input w-full resize-y"
      rows={2}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v.trim())}
      onKeyDown={(e) => e.stopPropagation()}
    />
  );
}

function Thumb({src, title, size = 'h-12 w-12'}: {src: string | null; title: string; size?: string}) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`${size} shrink-0 rounded-lg object-cover`} onError={() => setFailed(true)} />;
  }
  const initials = title
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return <span className={`${size} grid shrink-0 place-items-center rounded-lg bg-accent/15 text-xs font-bold text-accent`}>{initials}</span>;
}

function StatusNote({article, missing}: {article: EditorArticle | null; missing?: string}) {
  if (!article) {
    return missing ? <p className="mt-1 text-xs text-danger">No existe ningún artículo «{missing}». En el sitio no se mostrará.</p> : null;
  }
  if (article.status !== 'publicado') {
    return <p className="mt-1 text-xs text-warn">Este artículo está en {article.status}: no aparecerá en el sitio hasta que lo publiques.</p>;
  }
  return null;
}

/** Selector de artículos: primero los del universo indicado. */
function useArticlePicker(universeId: string | undefined, onPick: (a: EditorArticle) => void) {
  const {articles} = useUniverseHelpers();
  const [open, setOpen] = useState(false);
  const sorted = useMemo(
    () => [...articles].sort((a, b) => Number(b.universeId === universeId) - Number(a.universeId === universeId)),
    [articles, universeId],
  );
  // Páginas principales (sin categoría) del universo: portada, Personajes, Libros… arriba de la lista.
  const featured = useMemo(
    () => articles.filter((a) => a.universeId === universeId && !a.categorySlug).map((a) => a.id),
    [articles, universeId],
  );
  const picker = open ? (
    <LinkPicker
      targets={sorted}
      featured={featured}
      onClose={() => setOpen(false)}
      onPick={(t) => {
        onPick(t as EditorArticle);
        setOpen(false);
      }}
    />
  ) : null;
  return {openPicker: () => setOpen(true), picker};
}

// ─────────────────────────── Artículo destacado ───────────────────────────

export function FeaturedArticleEditor(props: JsxEditorProps) {
  const {get, set} = useAttrs(props);
  const h = useUniverseHelpers();
  const pluginId = get('pluginId');
  const docId = get('docId');
  const article = h.articleByDocId(pluginId, docId);
  const universe = h.byPlugin(pluginId) ?? h.current;
  const {openPicker, picker} = useArticlePicker(universe?.id, (a) => {
    const u = h.universes.find((x) => x.id === a.universeId);
    // `to` sobrescribe el enlace calculado: al elegir otro artículo se descarta.
    set({docId: a.docId, pluginId: u?.pluginId, to: undefined});
  });

  return (
    <Card title="Artículo destacado" help="Muestra la portada, el título y el inicio de un artículo, con enlace a él." props={props}>
      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2">
        {article ? (
          <>
            <Thumb src={h.imageUrl(article.image)} title={article.title} size="h-16 w-16" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{get('title') || article.title}</p>
              <p className="line-clamp-2 text-xs text-muted">{article.description || `${article.universe} · ${article.category || 'raíz'}`}</p>
            </div>
          </>
        ) : (
          <p className="flex-1 px-1 text-muted">{docId ? 'Artículo no encontrado.' : 'Aún no has elegido un artículo.'}</p>
        )}
        <button type="button" className="btn btn-primary shrink-0 text-xs" onClick={openPicker}>
          {article ? 'Cambiar' : 'Elegir artículo'}
        </button>
      </div>
      <StatusNote article={article} missing={docId} />
      <div className="mt-3">
        <Field label="Título visible (opcional)" hint="Si lo dejas vacío se usa el título del artículo.">
          <TextInput value={get('title') ?? ''} placeholder={article?.title ?? ''} onCommit={(v) => set({title: v || undefined})} />
        </Field>
      </div>
      {picker}
    </Card>
  );
}

// ─────────────────────────── Miembros de familia ───────────────────────────

export function FamilyMemberGridEditor(props: JsxEditorProps) {
  const {get, set} = useAttrs(props);
  const h = useUniverseHelpers();
  const pluginId = get('pluginId');
  const universe = h.byPlugin(pluginId) ?? h.current;
  const members = stringsOf(get('members'));

  const save = (list: string[]) => set({pluginId: pluginId ?? universe?.pluginId, members: {expression: JSON.stringify(list)}});
  const move = (i: number, d: number) => {
    const next = [...members];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    save(next);
  };
  const {openPicker, picker} = useArticlePicker(universe?.id, (a) => {
    if (a.universeId !== universe?.id) return; // el componente solo ve artículos de su universo
    if (!members.includes(a.docId)) save([...members, a.docId]);
  });

  return (
    <Card
      title="Miembros de la familia"
      help={`Cuadrícula con la foto y el nombre de cada miembro, enlazados a su ficha${universe ? ` (${universe.label})` : ''}.`}
      props={props}
    >
      <ul className="space-y-1.5">
        {members.map((id, i) => {
          const a = h.articleByDocId(pluginId, id);
          return (
            <li key={id} className="flex items-center gap-2 rounded-lg border border-line bg-surface p-1.5">
              <Thumb src={h.imageUrl(a?.image)} title={a?.title ?? id.split('/').pop() ?? id} size="h-9 w-9" />
              <span className="min-w-0 flex-1 truncate">
                {a?.title ?? id}
                {!a ? <span className="ml-2 text-xs text-danger">no existe</span> : null}
                {a && a.status !== 'publicado' ? <span className="ml-2 text-xs text-warn">{a.status}: sin enlace</span> : null}
              </span>
              <button type="button" className="btn btn-ghost px-1.5 py-0.5 text-xs" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
                ↑
              </button>
              <button type="button" className="btn btn-ghost px-1.5 py-0.5 text-xs" disabled={i === members.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">
                ↓
              </button>
              <button type="button" className="btn btn-ghost px-1.5 py-0.5 text-xs text-danger" onClick={() => save(members.filter((m) => m !== id))} aria-label="Quitar">
                ✕
              </button>
            </li>
          );
        })}
        {!members.length ? <li className="text-xs text-muted">Sin miembros todavía.</li> : null}
      </ul>
      <button type="button" className="btn mt-2 text-xs" onClick={openPicker}>
        + Añadir miembro
      </button>
      <p className="mt-1 text-xs text-muted">Solo se pueden añadir artículos de {universe?.label ?? 'este universo'}.</p>
      {picker}
    </Card>
  );
}

// ─────────────────────────── Buscador de fichas ───────────────────────────

export function CardsFromFolderEditor(props: JsxEditorProps) {
  const {get, set} = useAttrs(props);
  const h = useUniverseHelpers();
  const pluginId = get('pluginId');
  const universe = h.byPlugin(pluginId) ?? h.current;
  const folder = get('folder') ?? '';
  const cats = h.categories.filter((c) => c.universeId === universe?.id);
  const inFolder = h.articles.filter((a) => a.universeId === universe?.id && a.categorySlug === folder);
  const published = inFolder.filter((a) => a.status === 'publicado').length;
  const filters = stringsOf(get('filterDimensions')).filter((_, i) => i % 2 === 1); // [{key, label}…] → etiquetas

  return (
    <Card
      title="Buscador de fichas"
      help="Tarjetas de todos los artículos de una categoría, con buscador y filtros."
      props={props}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Categoría" hint={folder ? `${published} artículo(s) publicados${inFolder.length > published ? ` · ${inFolder.length - published} sin publicar` : ''}.` : undefined}>
          <select
            className="input w-full"
            value={folder}
            onChange={(e) => set({folder: e.target.value, pluginId: pluginId ?? universe?.pluginId})}
          >
            {!cats.some((c) => c.slug === folder) ? <option value={folder}>{folder || 'Elige una categoría…'}</option> : null}
            {cats.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Texto del buscador (opcional)">
          <TextInput value={get('searchPlaceholder') ?? ''} placeholder="Buscar…" onCommit={(v) => set({searchPlaceholder: v || undefined})} />
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Descripción si el artículo no tiene (opcional)">
          <TextInput value={get('descriptionFallback') ?? ''} onCommit={(v) => set({descriptionFallback: v || undefined})} />
        </Field>
      </div>
      {filters.length ? (
        <p className="mt-2 text-xs text-muted">
          Filtros: {filters.join(', ')}. Para cambiarlos usa «Código».
        </p>
      ) : null}
    </Card>
  );
}

// ─────────────────────────── Artículos recientes ───────────────────────────

export function RecentArticlesEditor(props: JsxEditorProps) {
  const {get, set} = useAttrs(props);
  const h = useUniverseHelpers();
  const pluginId = get('pluginId');
  const universe = h.byPlugin(pluginId) ?? h.current;
  const limit = Number(get('limit') ?? 4) || 4;
  return (
    <Card
      title="Artículos recientes"
      help={`Los artículos de ${universe?.label ?? 'este universo'} actualizados más recientemente.`}
      props={props}
    >
      <Field label="¿Cuántos mostrar?">
        <select
          className="input w-32"
          value={limit}
          onChange={(e) => set({limit: {expression: e.target.value}, pluginId: pluginId ?? universe?.pluginId})}
        >
          {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Field>
    </Card>
  );
}

// ─────────────────────────── Carrusel de tarjetas ───────────────────────────

type TickerCard = {icon: string; title: string; text: string; to: string; external?: boolean};

/**
 * Lee `cards={[{icon: '📖', title: '…', …}]}` sin ejecutar código: solo literales.
 * null = la expresión usa algo más (variables, llamadas…) y solo se puede editar en «Código».
 */
function parseCards(expr: string | undefined): TickerCard[] | null {
  if (!expr?.trim()) return [];
  try {
    const node = parseExpressionAt(expr, 0, {ecmaVersion: 'latest'}) as unknown as AcornNode;
    if (node.type !== 'ArrayExpression') return null;
    const cards: TickerCard[] = [];
    for (const el of node.elements ?? []) {
      if (el?.type !== 'ObjectExpression') return null;
      const card: Record<string, unknown> = {};
      for (const p of el.properties ?? []) {
        const key = p.key?.type === 'Identifier' ? p.key.name : p.key?.value;
        const v = p.value;
        if (p.type !== 'Property' || typeof key !== 'string' || !v) return null;
        if (v.type === 'Literal') card[key] = v.value;
        else if (v.type === 'TemplateLiteral' && !v.expressions?.length) card[key] = v.quasis?.[0]?.value.cooked ?? '';
        else return null;
      }
      cards.push({
        icon: String(card.icon ?? ''),
        title: String(card.title ?? ''),
        text: String(card.text ?? ''),
        to: String(card.to ?? ''),
        ...(card.external === true ? {external: true} : {}),
      });
    }
    return cards;
  } catch {
    return null;
  }
}

type AcornNode = {
  type: string;
  elements?: (AcornNode | null)[];
  properties?: AcornNode[];
  key?: AcornNode;
  value?: AcornNode & {value?: unknown};
  name?: string;
  expressions?: unknown[];
  quasis?: {value: {cooked: string}}[];
} & Record<string, unknown>;

const jsString = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;

/** Mismo formato que se escribe a mano en El Códice (una tarjeta por bloque, comillas simples). */
function serializeCards(cards: TickerCard[]): string {
  const body = cards
    .map(
      (c) =>
        `  {\n    icon: ${jsString(c.icon)},\n    title: ${jsString(c.title)},\n    text: ${jsString(c.text)},\n    to: ${jsString(c.to)},` +
        `${c.external ? '\n    external: true,' : ''}\n  },`,
    )
    .join('\n');
  return `[\n${body}\n]`;
}

const SPEEDS = [
  {value: 30, label: 'Lenta'},
  {value: 60, label: 'Normal'},
  {value: 100, label: 'Rápida'},
];

const isExternal = (to: string) => /^https?:\/\//i.test(to);

function routeKey(href: string) {
  try {
    return decodeURI(href).replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  } catch {
    return href.toLowerCase();
  }
}

function TickerCardEditor({
  card,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  card: TickerCard;
  index: number;
  count: number;
  onChange: (c: TickerCard) => void;
  onMove: (d: number) => void;
  onRemove: () => void;
}) {
  const h = useUniverseHelpers();
  const target = card.to && !isExternal(card.to) ? h.articles.find((a) => routeKey(a.href) === routeKey(card.to)) : null;
  const {openPicker, picker} = useArticlePicker(h.universeId, (a) => onChange({...card, to: a.href, external: undefined}));
  const set = (patch: Partial<TickerCard>) => onChange({...card, ...patch});

  return (
    <li className="flex flex-col rounded-xl border border-line bg-surface p-3 shadow-sm">
      {/* La tarjeta tal como se ve en el sitio: icono grande, título y texto. */}
      <div className="flex items-start gap-2">
        <TextInput
          className="h-11 w-11 shrink-0 rounded-lg border border-line bg-bg text-center text-2xl focus:border-accent focus:outline-none"
          value={card.icon}
          maxLength={8}
          label="Icono (emoji)"
          title="Icono: un emoji o símbolo corto (Win + . abre el selector de emojis)"
          onCommit={(v) => set({icon: v})}
        />
        <div className="flex shrink-0 flex-col">
          <button type="button" className="px-1 text-xs text-muted hover:text-ink disabled:opacity-30" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Mover antes">
            ←
          </button>
          <button type="button" className="px-1 text-xs text-muted hover:text-ink disabled:opacity-30" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Mover después">
            →
          </button>
        </div>
        <span className="flex-1" />
        <button type="button" className="px-1 text-xs text-danger" onClick={onRemove} aria-label="Quitar tarjeta">
          ✕
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        <TextInput value={card.title} placeholder="Título" onCommit={(v) => set({title: v})} />
        <TextArea value={card.text} placeholder="Texto breve" onCommit={(v) => set({text: v})} />
      </div>
      <div className="mt-2 border-t border-line pt-2 text-xs">
        <span className="mb-1 block font-semibold text-muted">Al hacer clic va a</span>
        {target ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate" title={card.to}>
              {target.title}
              {target.status !== 'publicado' ? <span className="ml-1 text-warn">({target.status})</span> : null}
            </span>
            <button type="button" className="shrink-0 text-accent" onClick={() => set({to: ''})}>
              Cambiar
            </button>
          </div>
        ) : (
          <div className="flex gap-1">
            <TextInput
              value={card.to}
              placeholder="/ruta o https://…"
              onCommit={(v) => set({to: v, external: isExternal(v) || undefined})}
            />
            <button type="button" className="btn shrink-0 px-2 text-xs" onClick={openPicker} title="Elegir un artículo">
              Artículo
            </button>
          </div>
        )}
        {!card.to ? <p className="mt-1 text-warn">Falta el destino.</p> : null}
        {card.to && !target && !isExternal(card.to) ? (
          <p className="mt-1 text-danger">No hay ningún artículo con esta ruta: el despliegue fallará si no existe esa página.</p>
        ) : null}
        {isExternal(card.to) ? <p className="mt-1 text-muted">Enlace externo: se abre en otra pestaña.</p> : null}
      </div>
      {picker}
    </li>
  );
}

export function CardTickerEditor(props: JsxEditorProps) {
  const {get, set} = useAttrs(props);
  const cards = parseCards(get('cards'));
  const speed = Number(get('speed') ?? 60) || 60;
  const pause = get('pauseOnHover')?.trim() !== 'false';

  if (cards === null) {
    return (
      <Card title="Carrusel de tarjetas" help="Tarjetas con icono, título y texto que se desplazan solas y enlazan a otras páginas." props={props}>
        <p className="text-xs text-warn">Este carrusel usa código que el formulario no puede leer. Edítalo con «Código».</p>
      </Card>
    );
  }

  const save = (next: TickerCard[]) => set({cards: {expression: serializeCards(next)}});
  const update = (i: number, c: TickerCard) => save(cards.map((x, j) => (j === i ? c : x)));
  const move = (i: number, d: number) => {
    const next = [...cards];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    save(next);
  };

  return (
    <Card title="Carrusel de tarjetas" help="Tarjetas con icono, título y texto que se desplazan solas y enlazan a otras páginas." props={props}>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((c, i) => (
          <TickerCardEditor
            key={i}
            card={c}
            index={i}
            count={cards.length}
            onChange={(next) => update(i, next)}
            onMove={(d) => move(i, d)}
            onRemove={() => save(cards.filter((_, j) => j !== i))}
          />
        ))}
        <li>
          <button
            type="button"
            className="grid h-full min-h-40 w-full place-items-center rounded-xl border-2 border-dashed border-line text-sm text-muted hover:border-accent hover:text-accent"
            onClick={() => save([...cards, {icon: '✨', title: '', text: '', to: ''}])}
          >
            + Añadir tarjeta
          </button>
        </li>
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted">Velocidad</span>
          <div className="flex overflow-hidden rounded-lg border border-line">
            {SPEEDS.map((s) => (
              <button
                key={s.value}
                type="button"
                className={`px-2.5 py-1 text-xs ${speed === s.value ? 'bg-accent font-semibold text-accent-ink' : 'hover:bg-accent/10'}`}
                // 60 es el valor por defecto del componente: no hace falta escribirlo.
                onClick={() => set({speed: s.value === 60 ? undefined : {expression: String(s.value)}})}
              >
                {s.label}
              </button>
            ))}
          </div>
          {!SPEEDS.some((s) => s.value === speed) ? <span className="text-xs text-muted">({speed} px/s)</span> : null}
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={pause}
            onChange={(e) => set({pauseOnHover: e.target.checked ? undefined : {expression: 'false'}})}
          />
          Pausar al pasar el ratón por encima
        </label>
      </div>
    </Card>
  );
}

// ─────────────────────────── Libros ───────────────────────────

function BookCovers({books, note}: {books: {book: EditorBook; reason?: string}[]; note?: string}) {
  const h = useUniverseHelpers();
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {books.map(({book, reason}) => (
          <div key={book.key} className={`w-20 text-center ${reason ? 'opacity-45' : ''}`} title={reason ?? book.label}>
            {book.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={h.imageUrl(book.cover) ?? ''} alt="" className="h-28 w-20 rounded-md object-cover shadow-sm" />
            ) : (
              <span className="grid h-28 w-20 place-items-center rounded-md p-1 text-xs font-semibold text-white" style={{background: book.color}}>
                {book.label}
              </span>
            )}
            <p className="mt-1 line-clamp-2 text-[11px] leading-tight">{book.label}</p>
            {reason ? <p className="text-[10px] leading-tight text-warn">{reason}</p> : null}
          </div>
        ))}
        {!books.length ? <p className="text-xs text-muted">Este universo no tiene libros todavía.</p> : null}
      </div>
      <p className="mt-2 text-xs text-muted">
        {note} Los libros se configuran en{' '}
        <a href="/libros" target="_blank" rel="noreferrer" className="text-accent">
          Libros ↗
        </a>
        .
      </p>
    </>
  );
}

function useUniverseBooks() {
  const h = useUniverseHelpers();
  return h.books.filter((b) => b.universeId === h.universeId);
}

export function BookRollEditor(props: JsxEditorProps) {
  const books = useUniverseBooks().map((book) => ({
    book,
    reason: !book.published
      ? 'no publicado'
      : !book.hasPublishedArticle
        ? 'sin ficha publicada'
        : !book.cover
          ? 'sin portada'
          : undefined,
  }));
  return (
    <Card title="Carrete de libros" help="Las portadas de los libros publicados de este universo, en orden de lectura." props={props}>
      <BookCovers books={books} note="Los atenuados no aparecerán." />
    </Card>
  );
}

export function LibrosHubEditor(props: JsxEditorProps) {
  const books = useUniverseBooks()
    .filter((b) => b.cover || b.tagline || b.synopsis)
    .map((book) => ({book, reason: book.published ? undefined : 'próximamente'}));
  return (
    <Card title="Orden de lectura" help="Lista de los libros del universo en orden, publicados y próximos, con sus fichas." props={props}>
      <BookCovers books={books} note="Solo aparecen libros con portada, lema o sinopsis." />
    </Card>
  );
}

export function BookDocHeaderEditor(props: JsxEditorProps) {
  return (
    <Card
      title="Cabecera de libro"
      help="Portada, sinopsis y datos del libro. Se rellena sola con la pestaña «Datos»: image, description, page_count, word_count y main_characters."
      props={props}
    />
  );
}

export function BookManuscriptStatsEditor(props: JsxEditorProps) {
  return (
    <Card
      title="Estadísticas del manuscrito"
      help="Gráficas de palabras, capítulos y personajes. Hoy solo existen los datos de Necromancia a Medianoche: en otro libro mostraría esos mismos números."
      props={props}
    />
  );
}
