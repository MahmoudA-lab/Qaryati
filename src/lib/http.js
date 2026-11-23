class HttpError extends Error {
  constructor(status, code, message, details) { super(message); this.status=status; this.code=code; this.details=details; }
}
const asyncHandler = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const parse = (schema, data) => {
 const result=schema.safeParse(data);
 if (!result.success) throw new HttpError(400,'VALIDATION_ERROR','Invalid request data',result.error.flatten());
 return result.data;
};
module.exports={HttpError,asyncHandler,parse};
