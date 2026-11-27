import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { handleCaptureUrlRequest, handleProxyWebRequest } from './server/capture-service';

function urlCapturePlugin(): Plugin {
  return {
    name: 'url-capture-api',
    configureServer(server) {
      server.middlewares.use('/api/capture-url', (req, res) => {
        handleCaptureUrlRequest(req, res);
      });
      server.middlewares.use('/api/proxy-web', (req, res) => {
        handleProxyWebRequest(req, res);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/capture-url', (req, res) => {
        handleCaptureUrlRequest(req, res);
      });
      server.middlewares.use('/api/proxy-web', (req, res) => {
        handleProxyWebRequest(req, res);
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_URL || '/',
  plugins: [react(), urlCapturePlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web'],
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== 'true',
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
