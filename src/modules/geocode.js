const express=require('express');
const {z}=require('zod');
const {asyncHandler,HttpError,parse}=require('../lib/http');
const {authenticate,requireRole}=require('../middleware/auth');

const router=express.Router();
const cache=new Map();
const TTL=10*60*1000;

async function geocode(q){
 const cached=cache.get(q);
 if(cached && cached.expires>Date.now()) return cached.data;

 const controller=new AbortController();
 const timeout=setTimeout(
  ()=>controller.abort(),
  Number(process.env.GEOCODE_TIMEOUT_MS)||3500
 );

 try{
  const url=new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q',q);
  url.searchParams.set('format','json');
  url.searchParams.set('limit','1');

  const response=await fetch(url,{
   signal:controller.signal,
   headers:{
    'User-Agent':'QaryatiEducationalBackend/1.0 (local course project)',
    'Accept':'application/json'
   }
  });

  if(!response.ok)
   throw new HttpError(503,'GEOCODER_UNAVAILABLE','Geocoding provider unavailable');

  const json=await response.json();

  const data=json.length?{
   displayName:json[0].display_name,
   latitude:Number(json[0].lat),
   longitude:Number(json[0].lon)
  }:null;

  cache.set(q,{data,expires:Date.now()+TTL});
  return data;

 }catch(err){
  if(err.name==='AbortError')
   throw new HttpError(504,'GEOCODER_TIMEOUT','External geocoder timed out');

  if(err instanceof HttpError)throw err;

  throw new HttpError(503,'GEOCODER_UNAVAILABLE','External geocoder unavailable');

 }finally{
  clearTimeout(timeout);
 }
}

/**
 * @swagger
 * tags:
 *   - name: Geocoding
 *     description: Geographic location lookup using OpenStreetMap
 */

/**
 * @swagger
 * components:
 *   schemas:
 *     GeocodeResult:
 *       type: object
 *       nullable: true
 *       properties:
 *         displayName:
 *           type: string
 *           example: Nablus, Palestine
 *         latitude:
 *           type: number
 *           format: double
 *           example: 32.2211
 *         longitude:
 *           type: number
 *           format: double
 *           example: 35.2544
 */

/**
 * @swagger
 * /api/v1/geocode:
 *   get:
 *     summary: Get geographic coordinates
 *     description: >
 *       Converts a location name into geographic coordinates
 *       using the OpenStreetMap Nominatim service.
 *       Results are cached for 10 minutes.
 *       Only ADMIN, EDITOR and VERIFIER roles are allowed.
 *     tags: [Geocoding]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         description: Location name to search for
 *         schema:
 *           type: string
 *           minLength: 3
 *           maxLength: 150
 *         example: Nablus, Palestine
 *
 *     responses:
 *       200:
 *         description: Geocoding request completed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   $ref: '#/components/schemas/GeocodeResult'
 *             examples:
 *               locationFound:
 *                 summary: Location found
 *                 value:
 *                   data:
 *                     displayName: Nablus, Palestine
 *                     latitude: 32.2211
 *                     longitude: 35.2544
 *               locationNotFound:
 *                 summary: No matching location
 *                 value:
 *                   data: null
 *
 *       400:
 *         description: Invalid query parameter
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       401:
 *         description: Missing or invalid authentication token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       403:
 *         description: User role is not authorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *
 *       503:
 *         description: External geocoding service unavailable
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               error:
 *                 code: GEOCODER_UNAVAILABLE
 *                 message: External geocoder unavailable
 *
 *       504:
 *         description: External geocoding service timed out
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               error:
 *                 code: GEOCODER_TIMEOUT
 *                 message: External geocoder timed out
 *
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */

router.get(
 '/',
 authenticate,
 requireRole('ADMIN','EDITOR','VERIFIER'),
 asyncHandler(async(req,res)=>{
  const {q}=parse(
   z.object({
    q:z.string().trim().min(3).max(150)
   }).strict(),
   req.query
  );

  const data=await geocode(q);
  res.json({data});
 })
);

module.exports=router;