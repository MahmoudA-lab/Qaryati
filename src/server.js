const app=require('./app');
const prisma=require('./lib/prisma');
const port=Number(process.env.PORT)||8000;
if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32){console.error('JWT_SECRET must be at least 32 characters');process.exit(1);}
const server=app.listen(port,()=>console.log(`Qaryati API listening on ${port}`));
async function shutdown(){server.close();await prisma.$disconnect();process.exit(0);}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
