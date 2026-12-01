import {handleSysopTelemetry,SYSOP_TELEMETRY_PATH} from '../../../../../server/sysop-telemetry-v1.mjs';

// Vercel rewrites the public telemetry path to this API function. Keep the
// canonical route identity, but do NOT erase the original query or fragment:
// the signed source handler must reject out-of-scope tenant parameters.
export function buildIncomingTelemetryRequest(req){
 const received=new URL(typeof req.url==='string'?req.url:SYSOP_TELEMETRY_PATH,'https://source.invalid');
 const canonical=new URL(SYSOP_TELEMETRY_PATH,'https://source.invalid');
 canonical.search=received.search;
 canonical.hash=received.hash;
 return new Request(canonical,{method:req.method,headers:req.headers});
}
export default async function handler(req,res){
 const request=buildIncomingTelemetryRequest(req);
 const result=await handleSysopTelemetry({request,env:process.env,sourceCommit:process.env.VERCEL_GIT_COMMIT_SHA});
 result.headers.forEach((v,k)=>res.setHeader(k,v));return res.status(result.status).json(await result.json());
}
