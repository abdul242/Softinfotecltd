import superjson from "superjson";
import { randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { generatePasswordHash } from "../helpers/generatePasswordHash";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const base = z.object({ action:z.string(), payload:z.record(z.string(),z.unknown()) });
   10	const contractCode = () => `SIT-CTR-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
   11	export async function handle(request:Request) {
   12	  try {
   13	    const {user}=await getServerUserSession(request);
   14	    if(user.role!=="admin" && user.role!=="super_admin") return new Response(superjson.stringify({error:"Administrator access required"}),{status:403,headers:{"Content-Type":"application/json"}});
   15	    const {action,payload}=base.parse(superjson.parse(await request.text()));
   16	    let entityId:string|number|bigint|null=null;
   17	    if(action==="customer.create") {
   18	      const x=z.object({name:z.string().trim().min(2).max(160),email:z.string().email().optional().or(z.literal("")),phone:z.string().max(40).optional(),company:z.string().max(160).optional(),address:z.string().max(500).optional()}).parse(payload);
   19	      const row=await db.insertInto("customers").values({name:x.name,email:x.email?.trim().toLowerCase()||null,phone:x.phone||null,company:x.company||null,address:x.address||null,status:"active"}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   20	    } else if(action==="category.create") {
   21	      const x=z.object({name:z.string().trim().min(2).max(120),description:z.string().max(500).optional(),defaultPrice:z.coerce.number().min(0).default(0)}).parse(payload);
   22	      const row=await db.insertInto("serviceCategories").values({name:x.name,description:x.description||null,defaultPrice:x.defaultPrice,active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   23	    } else if(action==="category.update") {
   24	      if(user.role!=="super_admin") return new Response(superjson.stringify({error:"Admin edits require Super Admin approval. Use the Edit action."}),{status:403});
   25	      const x=z.object({id:z.string().regex(/^\d+$/),name:z.string().trim().min(2).max(120),description:z.string().max(500).optional(),active:z.boolean()}).parse(payload);
   26	      await db.updateTable("serviceCategories").set({name:x.name,description:x.description||null,active:x.active}).where("id","=",x.id).execute(); entityId=x.id;
   27	    } else if(action==="sla.create") {
   28	      const x=z.object({name:z.string().trim().min(2).max(120),priority:z.enum(["low","normal","high","critical"]),responseMinutes:z.coerce.number().int().min(5).max(43200),resolutionMinutes:z.coerce.number().int().min(10).max(129600),categoryId:z.string().optional()}).parse(payload);
   29	      const row=await db.insertInto("slaPolicies").values({name:x.name,priority:x.priority,responseMinutes:x.responseMinutes,resolutionMinutes:x.resolutionMinutes,categoryId:x.categoryId||null,active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   30	    } else if(action==="asset.create") {
   31	      const x=z.object({name:z.string().trim().min(2).max(160),category:z.string().max(120).optional(),serialNumber:z.string().max(120).optional(),customerId:z.string().regex(/^\d+$/),installationDate:z.string().optional(),warrantyEnd:z.string().optional(),notes:z.string().max(2000).optional()}).parse(payload);
   32	      const row=await db.insertInto("assets").values({name:x.name,category:x.category||null,serialNumber:x.serialNumber||null,customerId:x.customerId,installationDate:x.installationDate?new Date(x.installationDate):null,warrantyEnd:x.warrantyEnd?new Date(x.warrantyEnd):null,notes:x.notes||null}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   33	    } else if(action==="subscription.create") {
   34	      const x=z.object({bundleName:z.string().trim().min(2).max(160),provider:z.string().max(100).optional(),dataAllowance:z.string().max(100).optional(),customerId:z.string().regex(/^\d+$/),renewalDate:z.string().datetime(),reminderDays:z.array(z.number().int().min(1).max(60)).length(3).optional()}).parse(payload);
   35	      const row=await db.insertInto("dataSubscriptions").values({bundleName:x.bundleName,provider:x.provider||null,dataAllowance:x.dataAllowance||null,customerId:x.customerId,renewalDate:new Date(x.renewalDate),reminderDays:x.reminderDays??[7,3,1],active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   36	    } else if(action==="staff.create") {
   37	      const x=z.object({displayName:z.string().trim().min(2).max(120),email:z.string().email().max(200),password:z.string().min(12).max(100)}).parse(payload);
   38	      const passwordHash=await generatePasswordHash(x.password);
   39	      const row=await db.transaction().execute(async trx=>{
   40	        const created=await trx.insertInto("users").values({displayName:x.displayName,email:x.email.trim().toLowerCase(),role:"engineer"}).returning("id").executeTakeFirstOrThrow();
   41	        await trx.insertInto("userPasswords").values({userId:created.id,passwordHash}).execute();
   42	        return created;
   43	      }); entityId=row.id;
   44	    } else if(action==="contract.create") {
   45	      const x=z.object({title:z.string().trim().min(2).max(180),customerId:z.string().regex(/^\d+$/),description:z.string().max(4000).optional(),startDate:z.string().optional(),endDate:z.string().optional(),value:z.coerce.number().nonnegative().optional(),status:z.enum(["draft","active","completed","expired","cancelled"])}).parse(payload);
   46	      const row=await db.insertInto("contracts").values({contractNumber:contractCode(),title:x.title,customerId:x.customerId,description:x.description||null,startDate:x.startDate?new Date(x.startDate):null,endDate:x.endDate?new Date(x.endDate):null,value:x.value??null,status:x.status}).returning(["id","contractNumber"]).executeTakeFirstOrThrow(); entityId=row.id;
   47	    } else if(action==="project.create") {
   48	      const x=z.object({name:z.string().trim().min(2).max(180),customerId:z.string().regex(/^\d+$/),contractId:z.string().optional(),description:z.string().max(4000).optional(),startDate:z.string().optional(),targetDate:z.string().optional(),status:z.enum(["planned","active","on_hold","completed","cancelled"]),progressPercent:z.coerce.number().int().min(0).max(100)}).parse(payload);
   49	      const row=await db.insertInto("projects").values({name:x.name,customerId:x.customerId,contractId:x.contractId||null,description:x.description||null,startDate:x.startDate?new Date(x.startDate):null,targetDate:x.targetDate?new Date(x.targetDate):null,status:x.status,progressPercent:x.progressPercent}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
   50	    } else {
   51	      return new Response(superjson.stringify({error:"Unsupported operation"}),{status:400,headers:{"Content-Type":"application/json"}});
   52	    }
   53	    await db.insertInto("auditLogs").values({actorId:user.id,action,entityType:action.split(".")[0],entityId,details:payload as any}).execute();
   54	    return new Response(superjson.stringify({ok:true,id:entityId==null?null:String(entityId)}),{status:201,headers:{"Content-Type":"application/json"}});
   55	  } catch(error) {
   56	    console.error("Operations change failed",error);
   57	    return new Response(superjson.stringify({error:error instanceof Error?error.message:"Unable to save change"}),{status:getHttpErrorStatus(error),headers:{"Content-Type":"application/json"}});
   58	  }
   59	}
   60	

