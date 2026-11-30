import react from '@vitejs/plugin-react'
import { defineConfig, transformWithOxc } from 'vite'

function transformJsxInJavaScript() {
  return {
    name: 'transform-jsx-in-javascript',
    enforce: 'pre',
    async transform(code, id) {
      const filePath = id.split('?')[0]
      if (!filePath.endsWith('.js') || !/[/\\](src|admin)[/\\]/.test(filePath)) return null

      const result = await transformWithOxc(code, filePath, {
        lang: 'jsx',
        jsx: { runtime: 'automatic', importSource: 'react' },
      })
      return { code: result.code, map: result.map }
    },
  }
}

export default defineConfig({
  plugins: [transformJsxInJavaScript(), react()],
  // The app keeps JSX in .js files, which Vite's dependency scanner cannot parse.
  // Listing the dependencies explicitly skips that scan (and its start-up error).
  optimizeDeps: {
    noDiscovery: true,
    include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client', 'react-router-dom'],
  },
  server: {
    port: 5173,
    // Fail clearly instead of silently moving to another port when the app is already running.
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
})
