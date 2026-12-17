import { defineConfig } from 'vite'
import { cp } from 'node:fs/promises'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'offline-pdf-resources',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        await Promise.all(
          ['cmaps', 'standard_fonts'].map((folder) =>
            cp('node_modules/pdfjs-dist/' + folder, dir + '/assets/pdf/' + folder, {
              recursive: true,
            }),
          ),
        )
      },
    },
  ],
  build: { target: 'es2022' },
  server: { strictPort: true },
})
