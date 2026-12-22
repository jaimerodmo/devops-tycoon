import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2022',
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-pixi',
              test: /[\\/]node_modules[\\/](pixi\.js|@pixi|earcut|eventemitter3|ismobilejs|parse-svg-path)/,
              priority: 30,
            },
            {
              name: 'vendor-supabase',
              test: /[\\/]node_modules[\\/]@supabase[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: 'game-canvas',
              test: /[\\/]src[\\/]canvas[\\/]/,
              priority: 15,
            },
            {
              name: 'game-engravings',
              test: /[\\/]src[\\/]ui[\\/](NewsEngravingSvg|ClientPortraitSvg|EngravingDefs)\.tsx$/,
              priority: 12,
            },
          ],
        },
      },
    },
  },
});
