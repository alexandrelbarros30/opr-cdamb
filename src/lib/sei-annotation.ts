export type AnnotationSource = { processo: string; numero: string; rg: string };
const key = (value: string) => value.replace(/\D/g, "");

/** Only reuse a complete pair from the exact process, never the current form. */
export function annotationData(processo: string, sources: AnnotationSource[]) {
  const found = sources.find((item) => key(item.processo) === key(processo)
    && /^\d{7,10}$/.test(item.numero) && /^\d{6}$/.test(key(item.rg)) && key(item.rg) !== "350007");
  return found ? { numero: found.numero, rg: key(found.rg) } : undefined;
}