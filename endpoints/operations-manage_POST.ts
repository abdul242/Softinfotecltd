import superjson from "superjson";
import { randomBytes } from "crypto";
import { z } from "zod";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { generatePasswordHash } from "../helpers/generatePasswordHash";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const base = z.object({ action:z.string(), payload:z.record(z.string(),z.unknown()) });
const contractCode = () => `SIT-CTR-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
export async function handle(request:Request) {
  try {
    const {user}=await getServerUserSession(request);
    if(user.role!=="admin" && user.role!=="super_admin") return new Response(superjson.stringify({error:"Administrator access required"}),{status:403,headers:{"Content-Type":"application/json"}});
    const {action,payload}=base.parse(superjson.parse(await request.text()));
    let entityId:string|number|bigint|null=null;
    if(action==="customer.create") {
      const x=z.object({name:z.string().trim().min(2).max(160),email:z.string().email().optional().or(z.literal("")),phone:z.string().max(40).optional(),company:z.string().max(160).optional(),address:z.string().max(500).optional()}).parse(payload);
      const row=await db.insertInto("customers").values({name:x.name,email:x.email?.trim().toLowerCase()||null,phone:x.phone||null,company:x.company||null,address:x.address||null,status:"active"}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="category.create") {
      const x=z.object({name:z.string().trim().min(2).max(120),description:z.string().max(500).optional(),defaultPrice:z.coerce.number().min(0).default(0)}).parse(payload);
      const row=await db.insertInto("serviceCategories").values({name:x.name,description:x.description||null,defaultPrice:x.defaultPrice,active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="category.update") {
      if(user.role!=="super_admin") return new Response(superjson.stringify({error:"Admin edits require Super Admin approval. Use the Edit action."}),{status:403});
      const x=z.object({id:z.string().regex(/^\d+$/),name:z.string().trim().min(2).max(120),description:z.string().max(500).optional(),active:z.boolean()}).parse(payload);
      await db.updateTable("serviceCategories").set({name:x.name,description:x.description||null,active:x.active}).where("id","=",x.id).execute(); entityId=x.id;
    } else if(action==="sla.create") {
      const x=z.object({name:z.string().trim().min(2).max(120),priority:z.enum(["low","normal","high","critical"]),responseMinutes:z.coerce.number().int().min(5).max(43200),resolutionMinutes:z.coerce.number().int().min(10).max(129600),categoryId:z.string().optional()}).parse(payload);
      const row=await db.insertInto("slaPolicies").values({name:x.name,priority:x.priority,responseMinutes:x.responseMinutes,resolutionMinutes:x.resolutionMinutes,categoryId:x.categoryId||null,active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="asset.create") {
      const x=z.object({name:z.string().trim().min(2).max(160),category:z.string().max(120).optional(),serialNumber:z.string().max(120).optional(),customerId:z.string().regex(/^\d+$/),installationDate:z.string().optional(),warrantyEnd:z.string().optional(),notes:z.string().max(2000).optional()}).parse(payload);
      const row=await db.insertInto("assets").values({name:x.name,category:x.category||null,serialNumber:x.serialNumber||null,customerId:x.customerId,installationDate:x.installationDate?new Date(x.installationDate):null,warrantyEnd:x.warrantyEnd?new Date(x.warrantyEnd):null,notes:x.notes||null}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="subscription.create") {
      const x=z.object({bundleName:z.string().trim().min(2).max(160),provider:z.string().max(100).optional(),dataAllowance:z.string().max(100).optional(),customerId:z.string().regex(/^\d+$/),renewalDate:z.string().datetime(),reminderDays:z.array(z.number().int().min(1).max(60)).length(3).optional()}).parse(payload);
      const row=await db.insertInto("dataSubscriptions").values({bundleName:x.bundleName,provider:x.provider||null,dataAllowance:x.dataAllowance||null,customerId:x.customerId,renewalDate:new Date(x.renewalDate),reminderDays:x.reminderDays??[7,3,1],active:true}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="staff.create") {
      const x=z.object({displayName:z.string().trim().min(2).max(120),email:z.string().email().max(200),password:z.string().min(12).max(100)}).parse(payload);
      const passwordHash=await generatePasswordHash(x.password);
      const row=await db.transaction().execute(async trx=>{
        const created=await trx.insertInto("users").values({displayName:x.displayName,email:x.email.trim().toLowerCase(),role:"engineer"}).returning("id").executeTakeFirstOrThrow();
        await trx.insertInto("userPasswords").values({userId:created.id,passwordHash}).execute();
        return created;
      }); entityId=row.id;
    } else if(action==="contract.create") {
      const x=z.object({title:z.string().trim().min(2).max(180),customerId:z.string().regex(/^\d+$/),description:z.string().max(4000).optional(),startDate:z.string().optional(),endDate:z.string().optional(),value:z.coerce.number().nonnegative().optional(),status:z.enum(["draft","active","completed","expired","cancelled"])}).parse(payload);
      const row=await db.insertInto("contracts").values({contractNumber:contractCode(),title:x.title,customerId:x.customerId,description:x.description||null,startDate:x.startDate?new Date(x.startDate):null,endDate:x.endDate?new Date(x.endDate):null,value:x.value??null,status:x.status}).returning(["id","contractNumber"]).executeTakeFirstOrThrow(); entityId=row.id;
    } else if(action==="project.create") {
      const x=z.object({name:z.string().trim().min(2).max(180),customerId:z.string().regex(/^\d+$/),contractId:z.string().optional(),description:z.string().max(4000).optional(),startDate:z.string().optional(),targetDate:z.string().optional(),status:z.enum(["planned","active","on_hold","completed","cancelled"]),progressPercent:z.coerce.number().int().min(0).max(100)}).parse(payload);
      const row=await db.insertInto("projects").values({name:x.name,customerId:x.customerId,contractId:x.contractId||null,description:x.description||null,startDate:x.startDate?new Date(x.startDate):null,targetDate:x.targetDate?new Date(x.targetDate):null,status:x.status,progressPercent:x.progressPercent}).returning("id").executeTakeFirstOrThrow(); entityId=row.id;
    } else {
      return new Response(superjson.stringify({error:"Unsupported operation"}),{status:400,headers:{"Content-Type":"application/json"}});
    }
    await db.insertInto("auditLogs").values({actorId:user.id,action,entityType:action.split(".")[0],entityId,details:payload as any}).execute();
    return new Response(superjson.stringify({ok:true,id:entityId==null?null:String(entityId)}),{status:201,headers:{"Content-Type":"application/json"}});
  } catch(error) {
    console.error("Operations change failed",error);
    return new Response(superjson.stringify({error:error instanceof Error?error.message:"Unable to save change"}),{status:getHttpErrorStatus(error),headers:{"Content-Type":"application/json"}});
  }
}
