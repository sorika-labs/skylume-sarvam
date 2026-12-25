/// <reference types="node" />

interface ImportMetaEnv {
  readonly VITE_APRICITY_API_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
