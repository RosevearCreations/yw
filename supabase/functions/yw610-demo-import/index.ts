// YW610 demo-only importer. Each request is bounded and retryable.
// Actual byte verification precedes the service-only canonical commit.
const COMPANY="03bcf48e-a4f5-4427-9aba-b0f91f39b16b";
const BUCKET="yw610-rosevear-demo";
const SHA=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const IMAGE=/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
const MAX=10*1024*1024;
const root=()=>Deno.env.get("SUPABASE_URL");
const secret=()=>Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const fail=(code:string)=>{throw new Error(code)};
const ORIGINS=new Set(["https://yw-alpha.vercel.app","https://yardweasels.ca","https://www.yardweasels.ca"]);
async function call(path:string, jwt:string, body?:unknown, raw=false){
 const r=await fetch(root()+path,{method:body===undefined?"GET":"POST",
 headers:{apikey:secret()!,"authorization":"Bearer "+jwt,...(body===undefined?{}:{"content-type":"application/json"})},
 body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)fail("DEPENDENCY_OR_AUTH_REJECTED");
 if(raw){
   if(Number(r.headers.get("content-length")||0)>MAX)fail("OBJECT_TOO_LARGE");
   const bytes=await r.arrayBuffer(); if(bytes.byteLength>MAX)fail("OBJECT_TOO_LARGE");return bytes;
 }
 return r.json();
}
async function digest(b:ArrayBuffer){return [...new Uint8Array(await crypto.subtle.digest("SHA-256",b))].map(v=>v.toString(16).padStart(2,"0")).join("");}
function claims(jwt:string){
 const part=jwt.split(".")[1].replaceAll("-","+").replaceAll("_","/");
 return JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));
}
Deno.serve(async(req)=>{
 const origin=req.headers.get("origin");
 if(origin&&!ORIGINS.has(origin))return new Response(null,{status:403});
 const cors:Record<string,string>=origin?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}:{};
 const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store",...cors}});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"METHOD_NOT_ALLOWED"},405);
 try{
  if(!root()||!secret())fail("SERVER_CONFIGURATION_HOLD");
  const h=req.headers.get("authorization")||"";
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(h))return json({error:"AUTH_REQUIRED"},401);
  const jwt=h.slice(7);
  const user=await call("/auth/v1/user",jwt);
  if(!UUID.test(user?.id||"")||await call("/rest/v1/rpc/ywi_610_import_authorized",jwt,{})!==true)return json({error:"DEMO_OWNER_REQUIRED"},403);
  const c=claims(jwt);
  if(c.sub!==user.id||c.aal!=="aal2"||!UUID.test(c.session_id||""))return json({error:"OWNER_SESSION_REQUIRED"},403);
  const input=await req.text();
  if(input.length>100000)return json({error:"REQUEST_TOO_LARGE"},413);
  const {kind,payload}=JSON.parse(input);
  if(!["property","image"].includes(kind)||payload?.synthetic!==true)fail("SYNTHETIC_RECORD_REQUIRED");
  if(kind==="image"){
   const id=payload.image_id,sha=payload.sha256;
   if(typeof id!=="string"||!IMAGE.test(id)||typeof sha!=="string"||!SHA.test(sha))fail("INVALID_IMAGE_ID");
   const path=COMPANY+"/images/"+id+"/"+sha+".webp";
   if(payload.object_path!==path)fail("INVALID_OBJECT_SCOPE");
   const bytes=await call("/storage/v1/object/authenticated/"+BUCKET+"/"+path,jwt,undefined,true) as ArrayBuffer;
   const a=new Uint8Array(bytes);
   if(a.length!==Number(payload.byte_count)||a.length<12||String.fromCharCode(...a.slice(0,4))!=="RIFF"||String.fromCharCode(...a.slice(8,12))!=="WEBP"||await digest(bytes)!==sha)fail("BYTE_VERIFICATION_FAILED");
  }
  const result=await call("/rest/v1/rpc/ywi_610_commit_verified",secret()!,{p_actor:user.id,p_session:c.session_id,p_kind:kind,p_payload:payload});
  if(!["imported","already_imported"].includes(result?.state))fail("COMMIT_NOT_CONFIRMED");
  return json(result);
 }catch(e){
  // Never echo tokens, upstream payloads or SQL details.
  const code=e instanceof Error?e.message:"UNKNOWN";
  const known=["DEPENDENCY_OR_AUTH_REJECTED","SERVER_CONFIGURATION_HOLD","OBJECT_TOO_LARGE","SYNTHETIC_RECORD_REQUIRED","INVALID_IMAGE_ID","INVALID_OBJECT_SCOPE","BYTE_VERIFICATION_FAILED","COMMIT_NOT_CONFIRMED"];
  return json({error:known.includes(code)?code:"IMPORT_REJECTED"},400);
 }
});
