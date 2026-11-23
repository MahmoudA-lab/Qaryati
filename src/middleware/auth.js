const jwt=require('jsonwebtoken');
const {HttpError}=require('../lib/http');
function authenticate(req,res,next){
 const token=/^Bearer (.+)$/i.exec(req.headers.authorization||'')?.[1];
 if(!token) return next(new HttpError(401,'UNAUTHENTICATED','Bearer token required'));
 try { req.user=jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256']});next(); }
 catch { next(new HttpError(401,'INVALID_TOKEN','Invalid or expired token')); }
}
const requireRole=(...roles)=>(req,res,next)=>roles.includes(req.user?.role)?next():next(new HttpError(403,'FORBIDDEN','Insufficient permissions'));
module.exports={authenticate,requireRole};
