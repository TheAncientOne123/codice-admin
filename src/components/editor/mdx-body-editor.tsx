'use client';

import '@mdxeditor/editor/style.css';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ButtonWithTooltip,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  type MDXEditorMethods,
  Separator,
  UndoRedo,
  diffSourcePlugin,
  headingsPlugin,
  insertJsx$,
  insertMarkdown$,
  jsxPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
} from '@mdxeditor/editor';
import {usePublisher} from '@mdxeditor/gurx';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import type {LinkTarget} from '@/lib/data/content-context';
import {type EditorData, EditorDataProvider, useUniverseHelpers} from './editor-data';
import {insertableFor, JSX_DESCRIPTORS} from './jsx-descriptors';
import {LinkPicker} from './link-picker';

function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () =>
      setDark(document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && mq.matches));
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return dark;
}

function LinkArticleButton({targets}: {targets: LinkTarget[]}) {
  const insertMarkdown = usePublisher(insertMarkdown$);
  const [open, setOpen] = useState(false);
  const h = useUniverseHelpers();
  const featured = useMemo(
    () => h.articles.filter((a) => a.universeId === h.universeId && !a.categorySlug).map((a) => a.id),
    [h.articles, h.universeId],
  );
  return (
    <>
      <ButtonWithTooltip title="Enlazar a otra ficha" onClick={() => setOpen(true)}>
        <span className="px-1 text-xs font-semibold">Ficha ↗</span>
      </ButtonWithTooltip>
      {open ? (
        <LinkPicker
          targets={targets}
          featured={featured}
          onClose={() => setOpen(false)}
          onPick={(t) => {
            insertMarkdown(`[${t.title}](${t.href})`);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Inserta <br /> (Mayús+Intro no se conserva al guardar en el modo visual). */
function LineBreakButton() {
  const insertJsx = usePublisher(insertJsx$);
  return (
    <ButtonWithTooltip title="Salto de línea dentro del párrafo" onClick={() => insertJsx({name: 'br', kind: 'text', props: {}})}>
      <span className="px-1 text-xs font-semibold">↵</span>
    </ButtonWithTooltip>
  );
}

function InsertComponentMenu() {
  const insertJsx = usePublisher(insertJsx$);
  const h = useUniverseHelpers();
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const items = insertableFor(h.current?.pluginId ?? '', h.categories.find((c) => c.universeId === h.universeId)?.slug ?? 'personajes');
  const setOpen = (open: boolean) => {
    const r = button.current?.getBoundingClientRect();
    if (!open || !r) return setPos(null);
    const width = 320;
    setPos({
      top: r.bottom + 4,
      left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)),
      maxHeight: Math.max(200, window.innerHeight - r.bottom - 16),
    });
  };
  const open = pos !== null;

  // La posición es fija respecto a la ventana: al desplazar o redimensionar, se cierra.
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.type === 'scroll' && menu.current?.contains(e.target as Node)) return; // desplazar la propia lista
      setPos(null);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <div className="ml-1">
      <button
        ref={button}
        type="button"
        className="rounded-md border border-line px-2 py-1 text-xs font-semibold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        + Componente
      </button>
      {/* En un portal: la barra de herramientas del editor recorta lo que sobresale. */}
      {pos
        ? createPortal(
            <>
              <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
              <ul
                ref={menu}
                className="card fixed z-50 w-80 overflow-y-auto py-1 text-left"
                style={{
                  top: pos.top,
                  left: pos.left,
                  maxHeight: pos.maxHeight,
                }}
                role="menu"
              >
                {items.map((i) => (
                  <li key={i.name}>
                    <button
                      type="button"
                      role="menuitem"
                      className="block w-full px-3 py-2 text-left hover:bg-accent/10"
                      onClick={() => {
                        insertJsx({
                          name: i.name,
                          kind: 'flow',
                          props: i.props,
                        });
                        setOpen(false);
                      }}
                    >
                      <span className="block text-sm font-semibold">{i.label}</span>
                      <span className="block text-xs text-muted">{i.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * Editor del cuerpo (MDX). Visual por defecto, con interruptor a código.
 * Si el contenido no se puede representar en modo visual, abre en modo código.
 */
export default function MdxBodyEditor({
  markdown,
  onChange,
  targets,
  editorData,
  onReady,
  onParseError,
}: {
  markdown: string;
  onChange: (md: string) => void;
  targets: LinkTarget[];
  /** Universo, artículos y libros para los editores de componentes. */
  editorData: EditorData;
  /** Acceso a getMarkdown()/setMarkdown() del editor una vez montado. */
  onReady?: (methods: MDXEditorMethods) => void;
  /** Se llama si el modo visual no puede leer el contenido (se abre en modo código). */
  onParseError?: (message: string) => void;
}) {
  const ref = useRef<MDXEditorMethods>(null);
  const dark = useDarkMode();
  const [parseError, setParseError] = useState<string | null>(null);
  const suggestions = useMemo(() => targets.map((t) => t.href), [targets]);

  useEffect(() => {
    if (ref.current) onReady?.(ref.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parseError]);

  const plugins = useMemo(
    () => [
      headingsPlugin(),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      tablePlugin(),
      linkPlugin(),
      linkDialogPlugin({linkAutocompleteSuggestions: suggestions}),
      jsxPlugin({jsxComponentDescriptors: JSX_DESCRIPTORS}),
      markdownShortcutPlugin(),
      diffSourcePlugin({viewMode: parseError ? 'source' : 'rich-text'}),
      toolbarPlugin({
        toolbarContents: () => (
          <DiffSourceToggleWrapper options={['rich-text', 'source']}>
            <UndoRedo />
            <Separator />
            <BlockTypeSelect />
            <BoldItalicUnderlineToggles options={['Bold', 'Italic']} />
            <ListsToggle options={['bullet', 'number']} />
            <Separator />
            <CreateLink />
            <LinkArticleButton targets={targets} />
            <LineBreakButton />
            <InsertThematicBreak />
            <InsertTable />
            <InsertComponentMenu />
          </DiffSourceToggleWrapper>
        ),
      }),
    ],
    // El editor se recrea solo al cambiar a modo código por error de lectura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parseError],
  );

  return (
    <EditorDataProvider value={editorData}>
      {parseError ? (
        <p className="mb-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs">
          Este artículo usa MDX que el modo visual no puede mostrar ({parseError}). Se abrió en modo código; puedes editarlo con normalidad.
        </p>
      ) : null}
      <MDXEditor
        key={parseError ? 'source' : 'rich'}
        ref={ref}
        markdown={markdown}
        onChange={(md, initialNormalize) => {
          if (!initialNormalize) onChange(md);
        }}
        onError={({error}) => {
          onParseError?.(error);
          setParseError((prev) => prev ?? error.slice(0, 120));
        }}
        plugins={plugins}
        className={`codice-mdx rounded-xl border border-line bg-surface ${dark ? 'dark-theme' : ''}`}
        contentEditableClassName="codice-prose"
      />
    </EditorDataProvider>
  );
}
