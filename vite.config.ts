import { readFileSync } from 'node:fs';
import { defineConfig, loadConfigFromFile, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function devGuides(): Plugin {
  return {
    name: 'midway-dev-guides',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0].slice(1);
        if (!path || !(path.endsWith('/') || path === 'sitemap.xml')) return next();
        try {
          const renderer = await server.ssrLoadModule('/scripts/site/pages.tsx');
          const data = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
          const pages = renderer.pagesFor(data);
          const page = pages.find((p: { path: string }) => p.path === path);
          if (path === 'sitemap.xml') {
            res.setHeader('Content-Type', 'application/xml');
            res.end(renderer.sitemap(pages));
          } else if (page) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(renderer.guideHtml(page, data, 'src/index.css'));
          } else next();
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(async (env) => {
  // Importing the whole React tree into the dev config forces a server restart on every edit.
  const site = env.command === 'build' && !process.env.TAURI_ENV_PLATFORM
    ? await loadConfigFromFile(env, 'scripts/site/build.config.tsx')
    : null;
  return {
    base: './',
    plugins: [react(), tailwindcss(), devGuides(), site?.config.plugins],
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: { manualChunks: { react: ['react', 'react-dom/client'] } },
      },
    },
  };
});
