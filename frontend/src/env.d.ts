/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" = run against the in-memory API simulation. */
  readonly VITE_API_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
