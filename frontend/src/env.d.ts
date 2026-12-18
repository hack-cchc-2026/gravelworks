/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" = run against the in-memory API simulation. */
  readonly VITE_API_MOCK?: string;
  /** Address of the help centre; without it, the help popover has no «Centro de ayuda» link. */
  readonly VITE_HELP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
