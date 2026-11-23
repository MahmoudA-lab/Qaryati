const express=require('express');
const {z}=require('zod');
const prisma=require('../lib/prisma');
const {audit}=require('../lib/audit');
const {asyncHandler,HttpError,parse}=require('../lib/http');
const {authenticate,requireRole}=require('../middleware/auth');
const router=express.Router({mergeParams:true});
const short=z.string().trim().min(1).max(200);
const schemas={
 names:{model:'villageName',schema:z.object({name:short,type:z.enum(['ALTERNATIVE','TRANSLITERATION','FORMER','HISTORICAL']),language:z.string().max(20).optional(),source:z.string().max(1000).optional()}).strict()},
 populations:{model:'populationRecord',schema:z.object({year:z.number().int().min(1800).max(2200),population:z.number().int().min(0),source:short,notes:z.string().max(1000).optional()}).strict()},
 events:{model:'historicalEvent',schema:z.object({title:short,year:z.number().int().min(-10000).max(2200).nullable().optional(),description:z.string().min(2).max(10000),source:z.string().max(1000).optional()}).strict()},
 landmarks:{model:'landmark',schema:z.object({name:short,category:short,description:z.string().max(5000).optional(),source:z.string().max(1000).optional(),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional()}).strict()},
 economy:{model:'economyItem',schema:z.object({name:short,category:short,description:z.string().max(5000).optional(),source:z.string().max(1000).optional()}).strict()},
 facilities:{model:'publicFacility',schema:z.object({name:short,category:short,description:z.string().max(5000).optional(),address:z.string().max(500).optional()}).strict()}
};
const owner=async(villageId)=>{
 const village=await prisma.village.findUnique({where:{id:villageId}});
 if(!village) throw new HttpError(404,'NOT_FOUND','Village not found');
 return village;
};
router.param('resource',(req,res,next,value)=>{
 if(!schemas[value]) return next(new HttpError(404,'NOT_FOUND','Unknown resource'));
 req.resource=schemas[value];req.resourceName=value;next();
});
router.get('/:resource',asyncHandler(async(req,res)=>{
 const village=await owner(req.params.villageId);
 if(!['PUBLISHED','VERIFIED'].includes(village.status)) throw new HttpError(404,'NOT_FOUND','Village not found');
 const data=await prisma[req.resource.model].findMany({where:{villageId:village.id},take:100,orderBy:req.resourceName==='populations'?{year:'desc'}:{id:'asc'}});
 res.json({data});
}));
router.post('/:resource',authenticate,requireRole('ADMIN','EDITOR'),asyncHandler(async(req,res)=>{
 const village=await owner(req.params.villageId);
 const data=parse(req.resource.schema,req.body);
 const created=await prisma.$transaction(async tx=>{
 const item=await tx[req.resource.model].create({data:{...data,villageId:village.id}});
 await tx.village.update({where:{id:village.id},data:{status:'DRAFT'}});
 await audit(tx,{entityType:req.resource.model,entityId:item.id,action:'CREATE',userId:req.user.sub,after:item});return item;
 });res.status(201).json({data:created});
}));
router.patch('/:resource/:id',authenticate,requireRole('ADMIN','EDITOR'),asyncHandler(async(req,res)=>{
 await owner(req.params.villageId);
 const data=parse(req.resource.schema.partial().refine(v=>Object.keys(v).length>0,'At least one field required'),req.body);
 const item=await prisma.$transaction(async tx=>{
 const old=await tx[req.resource.model].findFirst({where:{id:req.params.id,villageId:req.params.villageId}});
 if(!old) throw new HttpError(404,'NOT_FOUND','Record not found');
 const updated=await tx[req.resource.model].update({where:{id:old.id},data});
 await tx.village.update({where:{id:req.params.villageId},data:{status:'DRAFT'}});
 await audit(tx,{entityType:req.resource.model,entityId:old.id,action:'UPDATE',userId:req.user.sub,before:old,after:updated});return updated;
 });res.json({data:item});
}));
router.delete('/:resource/:id',authenticate,requireRole('ADMIN'),asyncHandler(async(req,res)=>{
 await owner(req.params.villageId);
 await prisma.$transaction(async tx=>{
 const old=await tx[req.resource.model].findFirst({where:{id:req.params.id,villageId:req.params.villageId}});
 if(!old) throw new HttpError(404,'NOT_FOUND','Record not found');
 await tx[req.resource.model].delete({where:{id:old.id}});
 await tx.village.update({where:{id:req.params.villageId},data:{status:'DRAFT'}});
 await audit(tx,{entityType:req.resource.model,entityId:old.id,action:'DELETE',userId:req.user.sub,before:old});
 });res.status(204).end();
}));
module.exports=router;
