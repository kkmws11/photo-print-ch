import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { config } from './config.js';
import { closeDatabase } from './db.js';
import { attachDisplayRelay } from './display-relay.js';
import { logger } from './logger.js';
import { startCleanup } from './cleanup.js';

await Promise.all([mkdir(config.dataDir,{recursive:true}),mkdir(config.storageRoot,{recursive:true}),mkdir(config.tempStorageRoot,{recursive:true})]);
const app=createApp();

// TLS_CERT_PATH and TLS_KEY_PATH are a pair. Configuring only one used to be
// silently ignored, which left the operator staring at a booth that never boots.
const certPath=config.TLS_CERT_PATH,keyPath=config.TLS_KEY_PATH;
if(Boolean(certPath)!==Boolean(keyPath))throw new Error('TLS_CERT_PATH and TLS_KEY_PATH must be set together (or both left empty).');
const useTls=Boolean(certPath&&keyPath);
const readTlsCredentials=()=>{try{return{cert:readFileSync(certPath!),key:readFileSync(keyPath!)}}catch(error){throw new Error(`TLS certificate or key could not be read: ${error instanceof Error?error.message:String(error)}`);}};

// Both branches must share one listen() path. The TLS branch used to build a
// server and never listen, every handle was unref'd, so Node exited silently.
const server=useTls?createHttpsServer(readTlsCredentials(),app):createHttpServer(app);
const displayRelay=attachDisplayRelay(server);
server.listen(config.PORT,config.HOST,()=>logger.info('Photo Booth server started',{url:config.publicShareUrl,scheme:useTls?'https':'http',mode:'local',host:config.HOST,port:config.PORT}));
server.on('error',error=>{logger.error('Photo Booth server failed',{message:error.message});closeDatabase();process.exit(1);});
startCleanup();
const stop=()=>{logger.info('Photo Booth server stopping');displayRelay.close();server.close(()=>{closeDatabase();process.exit(0);});setTimeout(()=>{closeDatabase();process.exit(1);},5000).unref();};
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
