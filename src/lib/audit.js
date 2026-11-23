const audit = (tx, {entityType,entityId,action,userId,before=null,after=null}) =>
 tx.auditLog.create({data:{entityType,entityId,action,userId,before,after}});
module.exports={audit};
