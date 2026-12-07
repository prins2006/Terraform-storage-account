import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const catalogTarget = process.env.VITE_CATALOG_PROXY_TARGET || 'http://localhost:3001';
const ordersTarget = process.env.VITE_ORDERS_PROXY_TARGET || 'http://localhost:3002';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api/v1/orders-diagnostics': {
        target: ordersTarget,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/v1\/orders-diagnostics/, '/api/v1/diagnostics'),
      },
      '/api/v1/orders': {
        target: ordersTarget,
        changeOrigin: true,
      },
      '/api/v1/cart': {
        target: ordersTarget,
        changeOrigin: true,
      },
      '/api': {
        target: catalogTarget,
        changeOrigin: true,
      },
      '/health': {
        target: catalogTarget,
        changeOrigin: true,
      },
    },
  },
});
