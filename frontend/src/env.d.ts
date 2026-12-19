/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" = run against the in-memory API simulation. */
  readonly VITE_API_MOCK?: string;
  /** Address of the help centre; without it, the help popover has no «Centro de ayuda» link. */
  readonly VITE_HELP_URL?: string;
  /** Personal Mercado Público ticket for the lookup by tender code; without it the documented example ticket is used. */
  readonly VITE_MP_TICKET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
