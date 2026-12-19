/**
 * Konva cannot read CSS variables: a colour of the design tokens is resolved from the
 * document at runtime. The fallback is the token value, only for environments without
 * the stylesheet (tests).
 */
export function tokenColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}
