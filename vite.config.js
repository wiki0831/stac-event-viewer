import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
export default defineConfig({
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
})
