import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
export async function handle(request:Request){
 try{
  const {user}=await getServerUserSession(request);
  let query=db.selectFrom("serviceRequests as r").leftJoin("customers as c","r.customerId","c.id").leftJoin("serviceCategories as sc","r.categoryId","sc.id").leftJoin("users as a","r.assignedTo","a.id").select(["r.id","r.reference","r.title","r.description","r.priority","r.status","r.createdAt","r.responseDueAt","r.resolutionDueAt","c.name as customerName","sc.name as categoryName","a.displayName as assignedTo"]).orderBy("r.createdAt","desc").limit(100);
  if(user.role==="user") query=query.where("r.createdBy","=",String(user.id));
  if(user.role==="support") query=query.where("r.assignedTo","=",String(user.id));
   10	  const requests=await query.execute();
   11	  return new Response(superjson.stringify({requests:requests.map(r=>({...r,id:String(r.id)}))}),{headers:{"Content-Type":"application/json"}});
   12	 }catch(error){console.error("Service request list failed",error);return new Response(superjson.stringify({error:"Unable to load service requests"}),{status:401,headers:{"Content-Type":"application/json"}})}
   13	}

