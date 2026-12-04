(async () => {
 const progress=document.getElementById('quick-status');
 try {
 const encoded=document.getElementById('quick-bytes').textContent;
 const chunks = [];
 for (let offset = 0; offset < encoded.length; offset += 262144) {
   const decoded = atob(encoded.slice(offset, offset + 262144));
   const part = new Uint8Array(decoded.length);
   for (let i = 0; i < decoded.length; i++) part[i] = decoded.charCodeAt(i);
   chunks.push(part);
 }
 document.getElementById('quick-bytes').remove();
 const stream = new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'));
 chunks.length = 0;
 const all=new Uint8Array(await new Response(stream).arrayBuffer());
 const urls=new Map();
 for(const [key,[ranges,type]] of Object.entries(ASSETS)){
   urls.set(key,URL.createObjectURL(new Blob(ranges.map(([start,length])=>all.subarray(start,start+length)),{type})));
 }
 const src=MODULES;
 function moduleURL(key){
   if(urls.has(key))return urls.get(key);
   const code=src[key].replace(/@APP:([\w./-]+)/g,(_,s)=>moduleURL(s));
   const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
   urls.set(key,url);return url;
 }
 globalThis.QuickURL=class extends URL {
   constructor(path,base){
     const parsed = new URL(path,base);
     const key = parsed.pathname.slice(1);
     const packagedFile = parsed.origin === 'https://app.invalid' && !key.endsWith('/');
     if (packagedFile && !urls.has(key)) throw new Error('Missing Quickplay resource: ' + key);
     super(packagedFile ? urls.get(key) : parsed.href);
   }
 };
 // File-origin workers can have a different opaque origin from the page. Build one
 // self-contained module for the worker, with no cross-origin module requests.
 const workerParts=[], built=new Set();
 function buildWorkerModule(key){
   if(built.has(key))return;
   const exported=[];
   const code=src[key].replace(/^import\s*\{([^}]+)\}\s*from\s*['"]@APP:([^'"]+)['"];?/gm,(_,names,dep)=>{
     buildWorkerModule(dep);
     return 'const {'+names.trim().replace(/\s+as\s+/g,':')+'}=records['+JSON.stringify(dep)+'];';
   }).replace(/^export\s+(const|let|function|class)\s+([\w$]+)/gm,(_,kind,name)=>{
     exported.push(name); return kind+' '+name;
   });
   workerParts.push('records['+JSON.stringify(key)+']=(()=>{'+code+'\nreturn {'+exported.join(',')+'};})();');
   built.add(key);
 }
 const workerKey='rivals/match-worker.mjs';
 buildWorkerModule(workerKey);
 urls.set(workerKey,URL.createObjectURL(new Blob(['const records={};\n'+workerParts.join('\n')],{type:'text/javascript'})));
 document.querySelectorAll('img[data-asset]').forEach(el=>{
   el.loading='eager';
   el.src=urls.get(el.dataset.asset);
 });
 document.querySelectorAll('style').forEach(el=>{el.textContent=el.textContent.replace(/QUICK_ASSET_([\w./-]+)/g,(_,s)=>urls.get(s));el.type='text/css';});
 await import(moduleURL('richmond/src/play.mjs'));
 progress.remove();
 }catch(err){progress.textContent='Could not start Quickplay. '+err.message;console.error(err);}
})();
