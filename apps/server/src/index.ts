import express from 'express';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Rooms} from './application/rooms.js';
import {realtime} from './infrastructure/realtime.js';

export function createApp(rooms?:Rooms) {
  const app=express();
  app.disable('x-powered-by');
  app.get('/health',(_req,res)=>res.json({ok:true}));
  const assets=resolve(process.cwd(),'apps/client/dist');
  app.use(express.static(assets));
  app.get('/{*path}',(_req,res)=>res.sendFile(resolve(assets,'index.html'),error=>{
    if(error && !res.headersSent) res.status(404).send('Build the client or use the Vite development server.');
  }));
  const http=createServer(app);
  return {http,...realtime(http,rooms)};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const server=createApp();
  const port=Number(process.env.PORT??3000);
  server.http.listen(port,'0.0.0.0',()=>console.log(`Cursed Delivery listening on ${port}`));
  const shutdown=()=>{void server.close().then(()=>process.exit(0));};
  process.once('SIGTERM',shutdown);
  process.once('SIGINT',shutdown);
}
