const http=require('http'),fs=require('fs'),path=require('path');
const root='D:/DS Work/noel-aurora';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.mp3':'audio/mpeg','.flac':'audio/flac','.wav':'audio/wav'};
http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html';
  const f=path.resolve(root,'.'+p);
  if(!f.startsWith(path.resolve(root))){res.writeHead(403);return res.end();}
  fs.readFile(f,(e,d)=>{ if(e){res.writeHead(404);return res.end('not found');} const h={'Content-Type':mime[path.extname(f)]||'application/octet-stream'}; if(path.extname(f)==='.mp3'){h['Accept-Ranges']='bytes'; const r=req.headers.range; if(r){const m=/bytes=(\d*)-(\d*)/.exec(r); const sz=d.length; let a=m&&m[1]?+m[1]:0, b=m&&m[2]?+m[2]:sz-1; if(a>=sz||b>=sz||a>b){res.writeHead(416,{'Content-Range':'bytes */'+sz});return res.end();} res.writeHead(206,{'Content-Type':'audio/mpeg','Content-Range':'bytes '+a+'-'+b+'/'+sz,'Accept-Ranges':'bytes','Content-Length':b-a+1}); return res.end(d.subarray(a,b+1));}} res.writeHead(200,h); res.end(d); });
}).listen(8931,'127.0.0.1',()=>console.log('noel preview on http://127.0.0.1:8931'));
