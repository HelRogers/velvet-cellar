import {getStore} from '@netlify/blobs'
const digest='d2d3f43568f2e006abd9f873cba3d95509fbbbff9dcd7ba11eea50d5354d6cb0'
const ok=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s)
const result=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
export default async req=>{
 if(req.method!=='POST'||req.headers.get('content-type')!=='application/json')return result({},405)
 const {key,id,op,v,token}=await req.json()
 if(!ok(id))return result({},400)
 const db=getStore({name:'cellar-night',consistency:'strong'})
 const get=k=>db.get(id+'/'+k,{type:'json'}),put=(k,x)=>db.setJSON(id+'/'+k,x)
 if(op==='guest'||op==='vote'){
  const p=await get('poll')
  if(!p||Date.now()>p.until)return result({closed:true})
  if(op==='guest')return result({names:p.names})
  if(!ok(token)||!Array.isArray(v)||v.length!==4||!v.every(i=>Number.isInteger(i)&&i>=0&&i<p.names.length))return result({},400)
  await db.setJSON(id+'/votes/'+token,v,{onlyIfNew:true})
  return result({saved:true})
 }
 if(typeof key!=='string'||Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex')!==digest)return result({},403)
 if(op==='open')await put('poll',{names:v,until:Date.now()+360000})
 if(op==='close')await put('poll',{until:0})
 if(op==='send')await put('request',{...v,serverAt:Date.now()})
 if(op==='read'){const data=await get('request');return result(data?.serverAt?{...data,ageMs:Math.max(0,Date.now()-data.serverAt)}:data)}
 if(op==='state')await put('state',{...v,serverAt:Date.now()})
 if(op==='status'){const data=await get('state');return result(data?.serverAt?{...data,ageMs:Math.max(0,Date.now()-data.serverAt)}:data)}
 if(op==='count'){
  const {blobs}=await db.list({prefix:id+'/votes/'})
  return result(await Promise.all(blobs.map(b=>db.get(b.key,{type:'json'}))))
 }
 return result({ok:true})
}

