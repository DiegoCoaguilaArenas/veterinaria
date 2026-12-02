import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // El servidor de prueba del backend (postman:fake) fija CORS_ORIGIN=http://localhost:5173:
  // por eso el puerto es fijo y, si está ocupado, Vite falla en vez de cambiar de puerto.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        // FullCalendar solo lo carga la página Agenda (React.lazy): queda fuera del chunk inicial.
        manualChunks: {
          fullcalendar: [
            '@fullcalendar/core',
            '@fullcalendar/daygrid',
            '@fullcalendar/interaction',
            '@fullcalendar/react',
            '@fullcalendar/timegrid',
          ],
          vendor: ['react', 'react-dom', 'react-router-dom', 'axios'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Zona fija: las pruebas de fechas no dependen de la zona horaria del equipo.
    env: { TZ: 'America/Lima' },
    globals: false,
    setupFiles: ['./src/test/setup.js'],
    css: false,
    clearMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/main.jsx', 'src/test/**', 'src/**/*.test.{js,jsx}'],
    },
  },
});
