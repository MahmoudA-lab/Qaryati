require('dotenv').config();
const bcrypt=require('bcryptjs');
const prisma=require('../src/lib/prisma');
async function main(){
 const email=process.env.ADMIN_EMAIL;
 const password=process.env.ADMIN_PASSWORD;
 if(!email||!password||password.length<12) throw new Error('Provide ADMIN_EMAIL and ADMIN_PASSWORD (min 12 characters) to seed');
 await prisma.user.upsert({where:{email},update:{},create:{email,passwordHash:await bcrypt.hash(password,12),role:'ADMIN'}});
 console.log('Admin account ready');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
