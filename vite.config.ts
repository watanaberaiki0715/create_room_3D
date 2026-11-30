import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The lazily loaded 3D viewer (Three.js) is ~1.2 MB on its own.
  build: { chunkSizeWarningLimit: 1500 },
})
