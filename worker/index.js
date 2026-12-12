import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import { portalHTML, portalCSS, portalJS, loginHTML } from 'cds:assets';

const DOMAIN='iitgn.ac.in';
const GOOGLE_KEYS=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const SESSION_COOKIE='__Host-cds_session';
const NONCE_COOKIE='__Host-cds_nonce';
const textEncoder=new TextEncoder();
const DEGREES=['B.Tech','M.Tech','M.Sc','PhD','BS-MS'];
const BRANCHES=['All branches','Computer Science','Electrical Engineering','Mechanical Engineering','Chemical Engineering','Civil Engineering','Materials Engineering','Mathematics','Physics','Chemistry','Biological Engineering','Cognitive Science','Other'];
const DOMAINS=['Software Engineering','AI & ML','Data Science','Core Engineering','Product & Design','Business & Analytics'];
const TYPES=['Internship','Full-time','Research'];
const MODES=['On-site','Hybrid','Remote'];
const securityHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups'};
function response(body,status=200,headers={}){return new Response(body,{status,headers:{...securityHeaders,...headers}});}
function json(data,status=200,headers={}){return response(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8',...headers});}
function cookieValue(request,name){for(const cookie of (request.headers.get('cookie')||'').split(';')){const i=cookie.indexOf('=');if(cookie.slice(0,i).trim()===name)return cookie.slice(i+1).trim();}return '';}
function cookie(name,value,age){return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;}
function signingKey(env){if(!env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_KEY.length<32)throw new Error('Authentication is not configured.');return textEncoder.encode(env.SESSION_SIGNING_KEY);}
function admin(user,env){return (env.CDS_ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).includes(user.email.toLowerCase());}
function sameOrigin(request){return request.headers.get('origin')===new URL(request.url).origin;}
function limitString(value,max=100){return typeof value==='string'?value.trim().slice(0,max):'';}
function idValid(id){return /^[a-zA-Z0-9_-]{1,100}$/.test(id);}
function fail(message,status=400){const e=new Error(message);e.status=status;throw e;}
function validURL(value){try{return ['https:','http:'].includes(new URL(value).protocol);}catch{return false;}}

export function checkGoogleClaims(payload,nonce){
 if(!payload.sub||!payload.exp||!payload.iat||payload.email_verified!==true||payload.hd!==DOMAIN||typeof payload.email!=='string'||payload.email.split('@').length!==2||payload.email.split('@')[1].toLowerCase()!==DOMAIN)fail('Please use your IIT Gandhinagar Google account.',403);
 if(!nonce||payload.nonce!==nonce)fail('This sign-in attempt expired. Refresh and try again.',401);
 return {sub:payload.sub,email:payload.email.toLowerCase(),name:typeof payload.name==='string'?payload.name.slice(0,100):payload.email.split('@')[0],domain:DOMAIN};
}
async function signedToken(user,env,origin,expiry='8h',purpose='session'){
 return new SignJWT({...user,purpose}).setProtectedHeader({alg:'HS256'}).setIssuer(origin).setAudience('cds-connect').setIssuedAt().setExpirationTime(expiry).sign(signingKey(env));
}
async function readSession(request,env){
 const token=cookieValue(request,SESSION_COOKIE);if(!token)return null;
 try{const {payload}=await jwtVerify(token,signingKey(env),{algorithms:['HS256'],issuer:new URL(request.url).origin,audience:'cds-connect'});if(payload.purpose!=='session'||!payload.sub||payload.domain!==DOMAIN||typeof payload.email!=='string'||payload.email.split('@').length!==2||payload.email.split('@')[1]!==DOMAIN)return null;return payload;}catch{return null;}
}
async function readJSON(request){const declared=Number(request.headers.get('content-length')||0);if(declared>20000)fail('Request too large.',413);const raw=await request.text();if(raw.length>20000)fail('Request too large.',413);try{return JSON.parse(raw);}catch{fail('Invalid request.');}}
async function loginPage(request,env){
 const origin=new URL(request.url).origin,cspNonce=crypto.randomUUID().replaceAll('-','');
 let nonce='',preauth='';
 if(env.GOOGLE_CLIENT_ID&&env.SESSION_SIGNING_KEY){nonce=crypto.randomUUID();preauth=await signedToken({nonce},env,origin,'5m','nonce');}
 const config=JSON.stringify({clientId:preauth?env.GOOGLE_CLIENT_ID:'',nonce}).replaceAll('<','\\u003c');
 const html=loginHTML.replaceAll('__CSP_NONCE__',cspNonce).replace('__AUTH_CONFIG__',config);
 const headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'self'; script-src 'self' 'nonce-${cspNonce}' https://accounts.google.com/gsi/client; style-src 'self' 'nonce-${cspNonce}' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src https://fonts.gstatic.com; img-src 'self' data: https://*.googleusercontent.com https://accounts.google.com; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; base-uri 'self'; form-action 'self'; object-src 'none'`};
 if(preauth)headers['Set-Cookie']=cookie(NONCE_COOKIE,preauth,300);
 return response(html,200,headers);
}
async function googleLogin(request,env){
 if(!sameOrigin(request))return json({error:'Invalid sign-in request.'},403);
 if(!env.GOOGLE_CLIENT_ID||!env.SESSION_SIGNING_KEY)return json({error:'Google sign-in setup is pending.'},503);
 const {credential}=await readJSON(request);if(typeof credential!=='string'||credential.length>16000)return json({error:'Invalid Google credential.'},400);
 let preauth;
 try{({payload:preauth}=await jwtVerify(cookieValue(request,NONCE_COOKIE),signingKey(env),{algorithms:['HS256'],issuer:new URL(request.url).origin,audience:'cds-connect'}));if(preauth.purpose!=='nonce')throw new Error();}catch{return json({error:'This sign-in attempt expired. Refresh and try again.'},401);}
 let verified;
 try{({payload:verified}=await jwtVerify(credential,GOOGLE_KEYS,{algorithms:['RS256'],issuer:['accounts.google.com','https://accounts.google.com'],audience:env.GOOGLE_CLIENT_ID,requiredClaims:['sub','exp','iat','email','email_verified','hd','nonce'],maxTokenAge:'10m'}));}catch{return json({error:'Google sign-in could not be verified. Please try again.'},401);}
 const user=checkGoogleClaims(verified,preauth.nonce);
 const session=await signedToken(user,env,new URL(request.url).origin);
 const result=json({ok:true});result.headers.append('Set-Cookie',cookie(SESSION_COOKIE,session,28800));result.headers.append('Set-Cookie',cookie(NONCE_COOKIE,'',0));return result;
}

function validateOpportunity(input,id){
 if(!input||typeof input!=='object')fail('Invalid opportunity.');
 const value={id,title:limitString(input.title,120),company:limitString(input.company,80),sector:limitString(input.sector,80),type:input.type,domain:input.domain,location:limitString(input.location,100),mode:input.mode,duration:limitString(input.duration,60),deadline:limitString(input.deadline,10),degrees:Array.isArray(input.degrees)?[...new Set(input.degrees.filter(x=>DEGREES.includes(x)))]:[],branches:Array.isArray(input.branches)?[...new Set(input.branches.filter(x=>BRANCHES.includes(x)))]:[],years:Array.isArray(input.years)?[...new Set(input.years.filter(x=>typeof x==='string'&&/^20\d{2}$/.test(x)))]:[],source:limitString(input.source,2000),description:limitString(input.description,6000),requirements:limitString(input.requirements,6000),palette:Number.isInteger(input.palette)&&input.palette>=0&&input.palette<8?input.palette:0,status:input.status||'draft'};
 if(!value.title||!value.company||!value.location||!value.description||!TYPES.includes(value.type)||!DOMAINS.includes(value.domain)||!MODES.includes(value.mode)||!['draft','review','published'].includes(value.status))fail('Complete the role details before saving.');
 if(value.source&&!validURL(value.source))fail('Enter a valid application URL.');
 if(value.deadline&&(!/^\d{4}-\d{2}-\d{2}$/.test(value.deadline)||Number.isNaN(new Date(value.deadline+'T00:00:00Z').getTime())))fail('Enter a valid deadline.');
 if(value.status==='published'&&!value.source)fail('Add an application link before publishing.');
 value.mark=value.company[0].toLowerCase();return value;
}
async function handleAPI(request,env,user){
 const path=new URL(request.url).pathname;
 if(request.method!=='GET'&&!sameOrigin(request))return json({error:'Invalid request origin.'},403);
 if(!env.DB)return json({error:'Portal storage is not connected.'},503);
 const isAdmin=admin(user,env);
 if(path==='/api/bootstrap'&&request.method==='GET'){
  const rows=await env.DB.prepare(isAdmin?'SELECT payload FROM opportunities ORDER BY created_at DESC':"SELECT payload FROM opportunities WHERE status = 'published' ORDER BY created_at DESC").all();
  const profileRow=await env.DB.prepare('SELECT payload FROM profiles WHERE user_id = ?').bind(user.sub).first();
  const profile={name:user.name,degree:'',branch:'',year:'',...(profileRow?JSON.parse(profileRow.payload):{})};
  const saved=await env.DB.prepare('SELECT opportunity_id FROM saved WHERE user_id = ?').bind(user.sub).all();
  return json({jobs:rows.results.map(row=>JSON.parse(row.payload)),profile,saved:saved.results.map(row=>row.opportunity_id),isAdmin});
 }
 if(path==='/api/profile'&&request.method==='PUT'){
  const data=await readJSON(request);const profile={name:limitString(data.name,80)||user.name,degree:data.degree,branch:data.branch,year:limitString(data.year,4)};
  if(!DEGREES.includes(profile.degree)||!BRANCHES.filter(b=>b!=='All branches').includes(profile.branch)||!/^20\d{2}$/.test(profile.year))return json({error:'Enter valid academic details.'},400);
  await env.DB.prepare('INSERT INTO profiles (user_id, payload) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET payload = excluded.payload').bind(user.sub,JSON.stringify(profile)).run();return json({profile});
 }
 const savedMatch=path.match(/^\/api\/saved\/([a-zA-Z0-9_-]{1,100})$/);
 if(savedMatch&&['POST','DELETE'].includes(request.method)){
  const id=savedMatch[1];if(request.method==='POST'){
   const job=await env.DB.prepare("SELECT id FROM opportunities WHERE id = ? AND status = 'published'").bind(id).first();if(!job)return json({error:'This opportunity is unavailable.'},404);
   await env.DB.prepare('INSERT OR IGNORE INTO saved (user_id, opportunity_id) VALUES (?, ?)').bind(user.sub,id).run();
  }else await env.DB.prepare('DELETE FROM saved WHERE user_id = ? AND opportunity_id = ?').bind(user.sub,id).run();return json({ok:true});
 }
 if(path==='/api/opportunities'||path.startsWith('/api/opportunities/')){
  if(!isAdmin)return json({error:'CDS access is required.'},403);
  const id=path.slice('/api/opportunities/'.length);
  if(path==='/api/opportunities'&&request.method==='POST'){
   const value=validateOpportunity(await readJSON(request),crypto.randomUUID());value.status='draft';value.added=new Date().toISOString().slice(0,10);
   await env.DB.prepare('INSERT INTO opportunities (id, payload, status, created_at) VALUES (?, ?, ?, ?)').bind(value.id,JSON.stringify(value),value.status,new Date().toISOString()).run();return json({job:value},201);
  }
  if(!idValid(id))return json({error:'Invalid opportunity.'},400);
  const existing=await env.DB.prepare('SELECT payload FROM opportunities WHERE id = ?').bind(id).first();if(!existing)return json({error:'Opportunity not found.'},404);
  if(request.method==='PUT'){
   const value=validateOpportunity(await readJSON(request),id);value.added=JSON.parse(existing.payload).added;
   await env.DB.prepare('UPDATE opportunities SET payload = ?, status = ? WHERE id = ?').bind(JSON.stringify(value),value.status,id).run();return json({job:value});
  }
  if(request.method==='DELETE'){
   if(JSON.parse(existing.payload).status!=='draft')return json({error:'Unpublish the opportunity before removing it.'},409);
   await env.DB.batch([env.DB.prepare('DELETE FROM saved WHERE opportunity_id = ?').bind(id),env.DB.prepare('DELETE FROM opportunities WHERE id = ?').bind(id)]);return json({ok:true});
  }
 }
 return json({error:'Not found.'},404);
}

export default {
 async fetch(request,env){try{
  const url=new URL(request.url),path=url.pathname;
  if(request.method==='POST'&&path==='/auth/google')return await googleLogin(request,env);
  if(request.method==='POST'&&path==='/auth/logout'){
   if(!sameOrigin(request))return json({error:'Invalid request origin.'},403);
   return json({ok:true},200,{'Set-Cookie':cookie(SESSION_COOKIE,'',0)});
  }
  const user=await readSession(request,env);
  if(path==='/')return user?response(null,303,{Location:'/app'}):await loginPage(request,env);
  if(!user){if(path.startsWith('/api/')||path==='/app.js'||path==='/styles.css')return json({error:'Sign in with your institute account to continue.'},401);return response(null,303,{Location:'/'});}
  if(path==='/app'&&request.method==='GET')return response(portalHTML,200,{'Content-Type':'text/html; charset=utf-8'});
  if(path==='/app.js'&&request.method==='GET')return response(portalJS,200,{'Content-Type':'text/javascript; charset=utf-8'});
  if(path==='/styles.css'&&request.method==='GET')return response(portalCSS,200,{'Content-Type':'text/css; charset=utf-8'});
  if(path.startsWith('/api/'))return await handleAPI(request,env,user);
  return response('Not found',404,{'Content-Type':'text/plain; charset=utf-8'});
 }catch(error){return json({error:error.status?error.message:'The portal could not complete this request.'},error.status||500);}}
};
