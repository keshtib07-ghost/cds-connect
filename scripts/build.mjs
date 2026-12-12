import {build} from 'esbuild';
import {readFile,mkdir,rm,cp,access} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=process.cwd();
await rm(resolve(root,'dist'),{recursive:true,force:true});
await mkdir(resolve(root,'dist/server'),{recursive:true});
await build({entryPoints:['worker/index.js'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,plugins:[{name:'cds-assets',setup(builder){builder.onResolve({filter:/^cds:assets$/},()=>({path:'assets',namespace:'cds'}));builder.onLoad({filter:/.*/,namespace:'cds'},async()=>{const files={portalHTML:'frontend/portal.html',portalCSS:'frontend/styles.css',portalJS:'frontend/app.js',loginHTML:'frontend/login.html'};const contents=(await Promise.all(Object.entries(files).map(async([name,file])=>`export const ${name}=${JSON.stringify(await readFile(resolve(root,file),'utf8'))};`))).join('\n');return {contents,loader:'js'};});}}]});
// Optional host metadata is omitted in an ordinary GitHub checkout.
try{await access('.openai/hosting.json');await mkdir('dist/.openai',{recursive:true});await cp('.openai/hosting.json','dist/.openai/hosting.json');}catch(error){if(error.code!=='ENOENT')throw error;}
await cp('drizzle','dist/drizzle',{recursive:true});
console.log('Built the protected CDS portal.');
