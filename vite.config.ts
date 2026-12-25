import { existsSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';


/** Development only: lets the app start while the sign-in packages are still installing. */
const standIn: Plugin = {
  name: 'missing-package-stand-in', enforce: 'pre', apply: 'serve',
  resolveId(id) {
    const m = id.match(/^(firebase|@capgo\/capacitor-social-login|@capacitor-community\/text-to-speech)(\/|$)/);
    return m && !existsSync(`node_modules/${m[1]}/package.json`) ? '\0missing-package' : null;
  },
  load: (id) => (id === '\0missing-package' ? 'export default {}' : null),
};

// `npm run phone`: phones only allow camera and motion sensors over https.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [standIn, react(), ...(mode === 'phone' ? [basicSsl()] : [])],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any));
