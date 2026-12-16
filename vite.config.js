import { readFileSync } from 'node:fs'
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
  base: './',
  publicDir: false,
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
  ],
}))
