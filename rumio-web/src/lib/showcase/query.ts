import { FILTERS, type ListQuery } from "./data";

export interface ListSearch {
  q?: string;
  cerca?: string;
  filtro?: string;
  pagina?: string;
}

export function parseQuery(sp: ListSearch, province?: string): ListQuery {
  const near = sp.cerca?.split(",").map(Number);
  return {
    province,
    q: sp.q?.trim().slice(0, 80) || undefined,
    filter: sp.filtro && FILTERS[sp.filtro] ? sp.filtro : undefined,
    near: near && near.length === 2 && near.every(Number.isFinite) ? [near[0], near[1]] : undefined,
    page: Math.max(1, Math.min(50, Number(sp.pagina) || 1)),
  };
}
