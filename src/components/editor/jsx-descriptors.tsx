'use client';

import {GenericJsxEditor, type JsxComponentDescriptor, type JsxEditorProps} from '@mdxeditor/editor';
import {
  BookDocHeaderEditor,
  BookManuscriptStatsEditor,
  BookRollEditor,
  CardsFromFolderEditor,
  CardTickerEditor,
  FamilyMemberGridEditor,
  FeaturedArticleEditor,
  LibrosHubEditor,
  RecentArticlesEditor,
} from './component-editors';

/**
 * Componentes de El Códice que pueden aparecer en el cuerpo de un artículo.
 * Cada uno se edita como formulario (GenericJsxEditor) dentro del editor visual.
 * `source` se omite: los imports los genera el renderizador al publicar.
 */

function FichaPlaceholder() {
  return (
    <div className="my-2 rounded-lg border border-dashed border-accent/60 bg-accent/5 px-4 py-3 text-sm">
      <strong>Ficha (Infobox)</strong> — se coloca aquí. Edítala en la pestaña «Ficha».
    </div>
  );
}

function LineBreakMarker() {
  return (
    <span className="mx-0.5 rounded bg-accent/15 px-1 text-xs text-accent" title="Salto de línea">
      ↵
    </span>
  );
}

function Labeled(label: string) {
  return function LabeledEditor(props: JsxEditorProps) {
    return (
      <div className="codice-jsx my-2 rounded-lg border border-line bg-surface-2 p-2">
        <p className="mb-1 px-1 text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
        <GenericJsxEditor {...props} />
      </div>
    );
  };
}

const s = (name: string) => ({name, type: 'string' as const});
const n = (name: string) => ({name, type: 'number' as const});
const e = (name: string) => ({name, type: 'expression' as const});

export const JSX_DESCRIPTORS: JsxComponentDescriptor[] = [
  {name: 'FichaInfobox', kind: 'flow', props: [], hasChildren: false, Editor: FichaPlaceholder},
  {
    name: 'WikiFloatFigure', kind: 'flow', hasChildren: false, Editor: Labeled('Figura flotante'),
    props: [s('image'), s('src'), s('alt'), s('caption'), s('subtitle'), s('align'), s('size'), s('credit'), s('author'), s('source'), s('width')],
  },
  {name: 'YouTubeEmbed', kind: 'flow', hasChildren: false, Editor: Labeled('Vídeo de YouTube'), props: [s('id'), s('url'), s('title'), n('start'), e('showWatchLink')]},
  {
    name: 'CardsFromFolder', kind: 'flow', hasChildren: false, Editor: CardsFromFolderEditor,
    props: [s('folder'), s('pluginId'), e('filterDimensions'), e('excludeIds'), s('descriptionFallback'), s('searchPlaceholder')],
  },
  {name: 'FamilyMemberGrid', kind: 'flow', hasChildren: false, Editor: FamilyMemberGridEditor, props: [s('pluginId'), e('members')]},
  {name: 'FeaturedArticle', kind: 'flow', hasChildren: false, Editor: FeaturedArticleEditor, props: [s('docId'), s('pluginId'), s('title'), s('to')]},
  {name: 'RecentArticles', kind: 'flow', hasChildren: false, Editor: RecentArticlesEditor, props: [s('pluginId'), n('limit')]},
  {name: 'CardTicker', kind: 'flow', hasChildren: false, Editor: CardTickerEditor, props: [e('cards'), n('speed'), e('pauseOnHover')]},
  {name: 'BestiaryCard', kind: 'flow', hasChildren: true, Editor: Labeled('Tarjeta de bestiario'), props: [s('title'), s('to'), e('image')]},
  {name: 'Infobox', kind: 'flow', hasChildren: false, Editor: Labeled('Ficha adicional'), props: [s('title'), s('caption'), e('image'), e('images'), e('rows')]},
  {name: 'BookRoll', kind: 'flow', hasChildren: false, Editor: BookRollEditor, props: [e('items'), s('ariaLabel')]},
  {name: 'LibrosHub', kind: 'flow', hasChildren: false, Editor: LibrosHubEditor, props: []},
  {name: 'BookManuscriptStats', kind: 'flow', hasChildren: false, Editor: BookManuscriptStatsEditor, props: []},
  {name: 'BookDocHeader', kind: 'flow', hasChildren: false, Editor: BookDocHeaderEditor, props: []},
  {name: 'Link', kind: 'text', hasChildren: true, Editor: GenericJsxEditor, props: [s('to')]},
  // Salto de línea forzado: el editor visual no conserva "dos espacios + Intro", así que se usa <br />.
  {name: 'br', kind: 'text', hasChildren: false, props: [], Editor: LineBreakMarker},
  // Cualquier otra etiqueta (p. ej. <div style={…} />): editable como JSX genérico.
  {name: '*', kind: 'flow', hasChildren: true, Editor: Labeled('Elemento JSX'), props: []},
];

type InsertProps = Record<string, string | {type: 'expression'; value: string}>;

/**
 * Plantillas del menú «Insertar componente». `pluginId` es el del universo del artículo
 * que se edita (antes estaba fijo en 'cronicas' y apuntaba a Crónicas desde cualquier universo).
 */
export function insertableFor(
  pluginId: string,
  firstCategory: string,
): {label: string; description: string; name: string; props: InsertProps}[] {
  return [
    {label: 'Artículo destacado', description: 'Portada, título e inicio de un artículo, con enlace.', name: 'FeaturedArticle', props: {pluginId}},
    {label: 'Miembros de familia', description: 'Cuadrícula con foto y nombre de varios personajes.', name: 'FamilyMemberGrid', props: {pluginId, members: {type: 'expression', value: '[]'}}},
    {label: 'Buscador de fichas', description: 'Tarjetas de una categoría, con buscador y filtros.', name: 'CardsFromFolder', props: {folder: firstCategory, pluginId}},
    {label: 'Artículos recientes', description: 'Los últimos artículos actualizados del universo.', name: 'RecentArticles', props: {pluginId, limit: {type: 'expression', value: '4'}}},
    {label: 'Carrete de libros', description: 'Portadas de los libros publicados del universo.', name: 'BookRoll', props: {}},
    {label: 'Orden de lectura', description: 'Libros del universo en orden, publicados y próximos.', name: 'LibrosHub', props: {}},
    {label: 'Figura flotante (imagen)', description: 'Imagen con pie de foto, a un lado del texto.', name: 'WikiFloatFigure', props: {image: 'https://', alt: '', caption: '', align: 'right', size: 'md'}},
    {label: 'Vídeo de YouTube', description: 'Vídeo incrustado.', name: 'YouTubeEmbed', props: {url: 'https://www.youtube.com/watch?v=', title: ''}},
    {label: 'Carrusel de tarjetas', description: 'Tarjetas con icono, título y texto que se desplazan solas.', name: 'CardTicker', props: {cards: {type: 'expression', value: "[{icon: '📖', title: 'Título', text: '', to: ''}]"}}},
    {label: 'Marcador de la ficha', description: 'Dónde va la ficha (Infobox) dentro del texto.', name: 'FichaInfobox', props: {}},
  ];
}
