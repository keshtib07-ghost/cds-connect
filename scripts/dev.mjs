import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync,readdirSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {randomBytes} from 'node:crypto';
import {SignJWT} from 'jose';
import worker from '../dist/server/index.js';
mkdirSync('.sites-runtime',{recursive:true});
const sqlite=new DatabaseSync('.sites-runtime/preview.sqlite');
sqlite.exec('CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY)');
for(const name of readdirSync('drizzle').sort()){if(!sqlite.prepare('SELECT name FROM applied_migrations WHERE name = ?').get(name)){sqlite.exec(readFileSync('drizzle/'+name,'utf8'));sqlite.prepare('INSERT INTO applied_migrations (name) VALUES (?)').run(name);}}
function prepare(sql){let args=[];return {bind(...values){args=values;return this;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async first(){return sqlite.prepare(sql).get(...args)||null;},async run(){return sqlite.prepare(sql).run(...args);}};}
// This local-only adapter is not imported or bundled into the hosted Worker.
const localDemo=process.env.CDS_LOCAL_PREVIEW==='1';
const env={GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,SESSION_SIGNING_KEY:process.env.SESSION_SIGNING_KEY||(localDemo?randomBytes(48).toString('base64url'):undefined),CDS_ADMIN_EMAILS:localDemo?'preview@iitgn.ac.in':process.env.CDS_ADMIN_EMAILS,DB:{prepare,async batch(items){sqlite.exec('BEGIN');try{const values=[];for(const i of items)values.push(await i.run());sqlite.exec('COMMIT');return values;}catch(e){sqlite.exec('ROLLBACK');throw e;}}}};
const {values:args}=parseArgs({options:{host:{type:'string'},port:{type:'string'},strictPort:{type:'boolean'}}});
const port=Number(args.port||process.env.PORT||4173);
if(localDemo){const sample=JSON.parse(readFileSync('scripts/demo-data.json','utf8'));for(const item of sample)sqlite.prepare('INSERT OR IGNORE INTO opportunities (id, payload, status, created_at) VALUES (?, ?, ?, ?)').run(item.id,JSON.stringify(item),item.status,item.added);}
createServer(async(req,res)=>{try{const chunks=[];for await(const c of req)chunks.push(c);const requestURL='http://'+(req.headers.host||'localhost:'+port)+req.url;const headers={...req.headers};if(localDemo){const session=await new SignJWT({sub:'local-design-review',email:'preview@iitgn.ac.in',name:'Design Preview',domain:'iitgn.ac.in',purpose:'session'}).setProtectedHeader({alg:'HS256'}).setIssuer(new URL(requestURL).origin).setAudience('cds-connect').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(env.SESSION_SIGNING_KEY));headers.cookie='__Host-cds_session='+session;}const request=new Request(requestURL,{method:req.method,headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(chunks)})});const result=await worker.fetch(request,env);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));}catch{res.writeHead(500);res.end('Preview could not load.');}}).listen(port,args.host||'0.0.0.0',()=>console.log(`CDS preview on port ${port}`));
