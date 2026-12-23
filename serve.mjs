import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('./dist/',import.meta.url));
const port=Number(process.env.PORT||8080);
// The ComfyUI the Draw panel talks to, forwarded under /comfy/ so the page needs no CORS change in ComfyUI.
const comfy=new URL(process.env.COMFY_URL||'http://127.0.0.1:8199');
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.txt':'text/plain;charset=utf-8','.yaml':'text/yaml;charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
/** Forward one request to ComfyUI and stream its answer back; a refused connection answers 502. */
function forward(req,res,name){
 const target=new URL(name.slice('/comfy'.length)+new URL(req.url,'http://localhost').search,comfy);
 const headers={...req.headers,host:comfy.host};delete headers.origin;delete headers.referer;
 const upstream=http.request(target,{method:req.method,headers},answer=>{res.writeHead(answer.statusCode,answer.headers);answer.pipe(res);});
 upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502,{'Content-Type':'text/plain'});res.end('ComfyUI is not reachable at '+comfy.origin);});
 req.pipe(upstream);
}
/** The render page's version line when dist/version.txt is not written (Pages writes it): the checkout's commit. */
function localVersion(){
 try {return 'commit '+execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root}).toString().trim()+', local';} catch {return 'local build';}
}
http.createServer(async(req,res)=>{
 try {
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(name==='/comfy'||name.startsWith('/comfy/')){forward(req,res,name);return;}
  const target=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!target.startsWith(root)){res.writeHead(403).end();return;}
  const bytes=await readFile(target).catch(error=>{if(name==='/version.txt')return localVersion();throw error;});
  res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-cache'}).end(bytes);   // no-cache: a rebaked skin or a pulled change shows on reload
 } catch {res.writeHead(404).end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Aether at http://127.0.0.1:'+port+' · ComfyUI at '+comfy.origin));
