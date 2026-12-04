import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(),tailwind()],
  server: {host:'0.0.0.0', proxy:{'/socket.io':{target:'http://127.0.0.1:3000',ws:true},'/health':'http://127.0.0.1:3000'}}
});
