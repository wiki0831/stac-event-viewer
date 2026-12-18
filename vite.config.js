import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
function phoneCatalog(mode) {
  const { VITE_STAC_CATALOG } = loadEnv(mode, process.cwd())
  if (!VITE_STAC_CATALOG || !URL.canParse(VITE_STAC_CATALOG)) return {}
  const url = new URL(VITE_STAC_CATALOG)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return {}
  // Only the configured local server can be proxied, never a query parameter.
  const prefix = '/_catalog'
  return {
    define: { 'import.meta.env.VITE_STAC_CATALOG': JSON.stringify(prefix + url.pathname + url.search) },
    server: {
      proxy: {
        [prefix + '/']: {
          target: url.origin,
          changeOrigin: true,
          rewrite: path => path.slice(prefix.length),
          configure(proxy) {
            proxy.on('proxyReq', req => {
              req.removeHeader('cookie')
              req.removeHeader('authorization')
            })
          },
        },
      },
    },
  }
}

export default defineConfig(({ command, mode }) => ({
  ...(command === 'serve' && mode === 'phone' ? phoneCatalog(mode) : {}),
  // Views are real paths (/collections/{id}/…), so assets need an absolute base.
  // For a GitHub Pages project site, build with BASE_PATH=/<repo>/.
  base: process.env.BASE_PATH || '/',
  publicDir: false,
  // maplibre-gl is about 1 MB but loads in its own chunk, after the page is interactive.
  // The GeoTIFF decoder uses top-level await: Safari 15, Chrome and Edge 89, Firefox 89.
  build: { chunkSizeWarningLimit: 1100, target: ['es2022', 'chrome89', 'edge89', 'firefox89', 'safari15'] },
  // The dev server pre-bundles dependencies with its own target. Pre-bundling loses the
  // GeoTIFF decoder's worker file, so those packages are served as they are.
  optimizeDeps: {
    esbuildOptions: { target: 'es2022' },
    exclude: ['@developmentseed/geotiff'],
  },
  // The GeoTIFF decoder pool starts module workers, which split into chunks like the app.
  worker: { format: 'es' },
  plugins: [
    {
      name: 'font-license',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'assets/barlow-condensed-LICENSE.txt',
          source: readFileSync('node_modules/@fontsource/barlow-condensed/LICENSE'),
        })
      },
    },
    {
      // GitHub Pages serves 404.html for any unknown path, so a copy of the app opens deep links.
      name: 'spa-fallback',
      writeBundle({ dir }) {
        copyFileSync(join(dir, 'index.html'), join(dir, '404.html'))
      },
    },
  ],
}))
