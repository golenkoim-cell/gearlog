import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The domain engine lives in supabase/functions/_shared/domain and is shared with the edge functions.
const domain = fileURLToPath(new URL('../supabase/functions/_shared/domain', import.meta.url));
const fixtures = fileURLToPath(new URL('../fixtures', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@domain': domain, '@fixtures': fixtures } },
  server: { fs: { allow: ['..'] } },
});
