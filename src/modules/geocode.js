const express=require('express');
const {z}=require('zod');
const {asyncHandler,HttpError,parse}=require('../lib/http');
const {authenticate,requireRole}=require('../middleware/auth');
const router=express.Router();
const cache=new Map();
const TTL=10*60*1000;
async function geocode(q){
 const cached=cache.get(q);if(cached && cached.expires>Date.now()) return cached.data;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),Number(process.env.GEOCODE_TIMEOUT_MS)||3500);
 try{
  const url=new URL('https://nominatim.openstreetmap.org/search');url.searchParams.set('q',q);url.searchParams.set('format','json');url.searchParams.set('limit','1');
  const response=await fetch(url,{signal:controller.signal,headers:{'User-Agent':'QaryatiEducationalBackend/1.0 (local course project)','Accept':'application/json'}});
  if(!response.ok) throw new HttpError(503,'GEOCODER_UNAVAILABLE','Geocoding provider unavailable');
  const json=await response.json();
  const data=json.length?{displayName:json[0].display_name,latitude:Number(json[0].lat),longitude:Number(json[0].lon)}:null;
  cache.set(q,{data,expires:Date.now()+TTL});return data;
 }catch(err){if(err.name==='AbortError') throw new HttpError(504,'GEOCODER_TIMEOUT','External geocoder timed out');if(err instanceof HttpError)throw err;throw new HttpError(503,'GEOCODER_UNAVAILABLE','External geocoder unavailable');}
 finally{clearTimeout(timeout);}
}
router.get('/',authenticate,requireRole('ADMIN','EDITOR','VERIFIER'),asyncHandler(async(req,res)=>{
 const {q}=parse(z.object({q:z.string().trim().min(3).max(150)}).strict(),req.query);
 const data=await geocode(q);res.json({data});
}));
module.exports=router;
