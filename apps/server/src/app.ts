import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import adminRouter from './routes-admin.js';
import displayAdsRouter from './routes-display-ads.js';
import framesRouter from './routes-frames.js';
import localRouter from './routes-local.js';
import publicRouter from './routes-public.js';
import { errorHandler, notFound } from './util.js';
export function createApp(){
  const app=express();app.disable('x-powered-by');app.set('trust proxy',process.env.TRUST_PROXY==='1'?1:false);app.use(helmet({contentSecurityPolicy:config.nodeEnv==='production'?{directives:{defaultSrc:["'self'"],imgSrc:["'self'",'blob:','data:'],mediaSrc:["'self'",'blob:'],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],fontSrc:["'self'",'data:'],connectSrc:["'self'",'ws:','wss:'],upgradeInsecureRequests:null}}:false}));app.use('/api/admin/frames',express.json({limit:'12mb'}));app.use('/api/admin/display-ads',express.json({limit:'12mb'}));app.use(express.json({limit:'768kb'}));
  app.use('/api',framesRouter);app.use('/api',displayAdsRouter);app.use('/api',publicRouter);app.use('/api',localRouter);app.use('/api',adminRouter);
  const webRoot=resolve(config.rootDir,'apps/web/dist');if(existsSync(webRoot)){app.use(express.static(webRoot,{maxAge:config.nodeEnv==='production'?'7d':0,index:false}));app.get('*splat',(req,res,next)=>{if(req.path.startsWith('/api/'))return next();res.setHeader('Cache-Control','no-store');res.sendFile(resolve(webRoot,'index.html'),{dotfiles:'allow'});});}
  app.use(notFound);app.use(errorHandler);return app;
}
