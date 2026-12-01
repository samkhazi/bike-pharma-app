/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TEST_TOOLS?: string;
  /** the ERP front door for the staff sign-in (src/staff.ts); https://panel.bikesurgeon.online when empty */
  readonly VITE_PANEL_URL?: string;
}
