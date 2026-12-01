'use client';

import {createContext, useContext} from 'react';
import type {LinkTarget} from '@/lib/data/content-context';

/** Artículo tal como lo necesitan los editores de componentes (selector + vista previa). */
export type EditorArticle = LinkTarget & {
  universeId: string;
  /** Id del documento en Docusaurus: `<categoría>/<id o slug>` (lo que esperan docId/members). */
  docId: string;
  categorySlug: string | null;
  image: string | null;
  description: string | null;
};

export type EditorUniverse = {id: string; label: string; pluginId: string; routeBase: string};
export type EditorCategory = {universeId: string; slug: string; label: string};
export type EditorBook = {
  key: string;
  label: string;
  color: string;
  cover: string | null;
  published: boolean;
  universeId: string | null;
  /** Tiene ficha publicada (el carrete solo muestra libros con ficha y portada). */
  hasPublishedArticle: boolean;
  tagline: string | null;
  synopsis: string | null;
};

export type EditorData = {
  /** Universo del artículo que se edita: valor por defecto de `pluginId`. */
  universeId: string;
  universes: EditorUniverse[];
  categories: EditorCategory[];
  articles: EditorArticle[];
  books: EditorBook[];
  /** Para resolver imágenes con ruta relativa del sitio (/img/…). */
  siteUrl: string;
};

const EMPTY: EditorData = {universeId: '', universes: [], categories: [], articles: [], books: [], siteUrl: ''};

const Ctx = createContext<EditorData>(EMPTY);

export const EditorDataProvider = Ctx.Provider;

export function useEditorData() {
  return useContext(Ctx);
}

/** Universo actual + helpers de búsqueda. */
export function useUniverseHelpers() {
  const data = useEditorData();
  const current = data.universes.find((u) => u.id === data.universeId) ?? null;
  const byPlugin = (pluginId: string | undefined) => data.universes.find((u) => u.pluginId === pluginId) ?? null;
  const articleByDocId = (pluginId: string | undefined, docId: string | undefined) => {
    const u = byPlugin(pluginId) ?? current;
    if (!u || !docId) return null;
    return data.articles.find((a) => a.universeId === u.id && a.docId === docId) ?? null;
  };
  const imageUrl = (src: string | null | undefined) => {
    if (!src) return null;
    if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) return src;
    return data.siteUrl ? `${data.siteUrl.replace(/\/$/, '')}${src.startsWith('/') ? '' : '/'}${src}` : null;
  };
  return {...data, current, byPlugin, articleByDocId, imageUrl};
}
