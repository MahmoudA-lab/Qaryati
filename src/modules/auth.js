const express=require('express');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const {z}=require('zod');
const prisma=require('../lib/prisma');
const {asyncHandler,HttpError,parse}=require('../lib/http');
const {authenticate,requireRole}=require('../middleware/auth');
const router=express.Router();
const credentials=z.object({email:z.string().email(),password:z.string().min(8)}).strict();
router.post('/login',asyncHandler(async(req,res)=>{
 const {email,password}=parse(credentials,req.body);
 const user=await prisma.user.findUnique({where:{email}});
 if(!user||!(await bcrypt.compare(password,user.passwordHash))) throw new HttpError(401,'INVALID_CREDENTIALS','Incorrect email or password');
 const token=jwt.sign({sub:user.id,role:user.role,email:user.email},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'2h',algorithm:'HS256'});
 res.json({token,tokenType:'Bearer',role:user.role});
}));
router.get('/me',authenticate,asyncHandler(async(req,res)=>{
 const user=await prisma.user.findUnique({where:{id:req.user.sub},select:{id:true,email:true,role:true}});
 if(!user) throw new HttpError(401,'INVALID_TOKEN','User not found');
 res.json({data:user});
}));
router.post('/users',authenticate,requireRole('ADMIN'),asyncHandler(async(req,res)=>{
 const input=parse(credentials.extend({role:z.enum(['ADMIN','EDITOR','VERIFIER','VIEWER']).default('VIEWER')}),req.body);
 const user=await prisma.user.create({data:{email:input.email,passwordHash:await bcrypt.hash(input.password,12),role:input.role},select:{id:true,email:true,role:true}});
 res.status(201).json({data:user});
}));
module.exports=router;
