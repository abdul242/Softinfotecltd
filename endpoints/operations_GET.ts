import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    const isAdmin = user.role === "admin" || user.role === "super_admin";
    const isSupport = user.role === "engineer" || user.role === "support";
   10	    const ownCustomer = user.role === "user" ? await db.selectFrom("customers").select("id").where("userId", "=", String(user.id)).executeTakeFirst() : null;
   11	    let taskQuery = db.selectFrom("tasks as t").leftJoin("serviceRequests as r","t.requestId","r.id").leftJoin("users as u","t.assignedTo","u.id").leftJoin("customers as c","r.customerId","c.id").select(["t.id","t.title","t.description","t.status","t.dueAt","t.completedAt","t.createdAt","t.assignedTo","r.reference","r.priority","r.createdAt as assignedAt","c.address as customerAddress","c.phone as customerPhone","c.name as customerName","u.displayName as assignee"]).orderBy("t.createdAt","desc").limit(200);
   12	    if (isSupport) taskQuery = taskQuery.where("t.assignedTo","=",String(user.id));
   13	    if (user.role === "user") taskQuery = taskQuery.where("r.customerId","=",ownCustomer?.id ?? "-1");
   14	    let requestQuery = db.selectFrom("serviceRequests as r").leftJoin("customers as c","r.customerId","c.id").leftJoin("serviceCategories as sc","r.categoryId","sc.id").leftJoin("users as a","r.assignedTo","a.id").select(["r.id","r.reference","r.title","r.description","r.priority","r.status","r.createdAt","r.responseDueAt","r.resolutionDueAt","c.name as customerName","sc.name as categoryName","a.displayName as assignedTo"]).orderBy("r.createdAt","desc").limit(200);
   15	    if (user.role === "user") requestQuery = requestQuery.where("r.customerId","=",ownCustomer?.id ?? "-1");
   16	    if (isSupport) requestQuery = requestQuery.where("r.assignedTo","=",String(user.id));
   17	    const [tasks, requests] = await Promise.all([taskQuery.execute(),requestQuery.execute()]);
   18	    if (!isAdmin) {
   19	      const customerId = ownCustomer;
   20	      const [assets,subscriptions,contracts,projects,notifications] = await Promise.all([
   21	        customerId ? db.selectFrom("assets").selectAll().where("customerId","=",customerId.id).orderBy("createdAt","desc").execute() : Promise.resolve([]),
   22	        customerId ? db.selectFrom("dataSubscriptions").selectAll().where("customerId","=",customerId.id).orderBy("renewalDate","asc").execute() : Promise.resolve([]),
   23	        customerId ? db.selectFrom("contracts").selectAll().where("customerId","=",customerId.id).orderBy("createdAt","desc").execute() : Promise.resolve([]),
   24	        customerId ? db.selectFrom("projects").selectAll().where("customerId","=",customerId.id).orderBy("createdAt","desc").execute() : Promise.resolve([]),
   25	        db.selectFrom("notificationLogs").select(["id","channel","message","status","createdAt","requestId","error"]).where("userId","=",String(user.id)).orderBy("createdAt","desc").limit(100).execute()
   26	      ]);
   27	      return new Response(superjson.stringify({tasks,requests,assets,subscriptions,contracts,projects,notifications,categories:[],customers:[],staff:[],slaPolicies:[]}),{headers:{"Content-Type":"application/json"}});
   28	    }
   29	    const [customers,categories,staff,slaPolicies,assets,subscriptions,contracts,projects,changeRequests,notifications] = await Promise.all([
   30	      db.selectFrom("customers").selectAll().orderBy("createdAt","desc").limit(300).execute(),
   31	      db.selectFrom("serviceCategories").selectAll().orderBy("name").execute(),
   32	      db.selectFrom("users").select(["id","displayName","email","role","accountCode","phone","address"]).where("role","in",["super_admin","admin","engineer","user"]).orderBy("displayName").execute(),
   33	      db.selectFrom("slaPolicies as s").leftJoin("serviceCategories as c","s.categoryId","c.id").select(["s.id","s.name","s.priority","s.responseMinutes","s.resolutionMinutes","s.active","s.categoryId","c.name as categoryName"]).orderBy("s.name").execute(),
   34	      db.selectFrom("assets").selectAll().orderBy("createdAt","desc").limit(300).execute(),
   35	      db.selectFrom("dataSubscriptions as d").leftJoin("customers as c","d.customerId","c.id").select(["d.id","d.bundleName","d.provider","d.dataAllowance","d.renewalDate","d.active","d.reminderDays","d.customerId","c.name as customerName"]).orderBy("d.renewalDate").limit(300).execute(),
   36	      db.selectFrom("contracts as c").leftJoin("customers as u","c.customerId","u.id").select(["c.id","c.contractNumber","c.title","c.description","c.status","c.startDate","c.endDate","c.value","c.customerId","u.name as customerName"]).orderBy("c.createdAt","desc").limit(300).execute(),
   37	      db.selectFrom("projects as p").leftJoin("customers as c","p.customerId","c.id").select(["p.id","p.name","p.description","p.startDate","p.contractId","p.customerId","p.status","p.progressPercent","p.targetDate","c.name as customerName"]).orderBy("p.createdAt","desc").limit(300).execute(),
   38	      (user.role==="super_admin" ? db.selectFrom("dataChangeRequests as d").leftJoin("users as u","u.id","d.requestedBy").select(["d.id","d.entityType","d.entityId","d.beforeData","d.proposedData","d.reason","d.status","d.createdAt","u.displayName as requestedByName"]).where("d.status","=","pending").orderBy("d.createdAt","desc").limit(200).execute() : db.selectFrom("dataChangeRequests as d").leftJoin("users as u","u.id","d.requestedBy").select(["d.id","d.entityType","d.entityId","d.beforeData","d.proposedData","d.reason","d.status","d.createdAt","u.displayName as requestedByName"]).where("d.requestedBy","=",String(user.id)).orderBy("d.createdAt","desc").limit(200).execute()),
   39	      db.selectFrom("notificationLogs").select(["id","userId","channel","message","status","createdAt","requestId","error"]).orderBy("createdAt","desc").limit(500).execute()
   40	    ]);
   41	    return new Response(superjson.stringify({tasks,requests,customers,categories,staff,slaPolicies,assets,subscriptions,contracts,projects,changeRequests,notifications,canCreateSuperAdmin:user.role==="super_admin"||!staff.some(s=>s.role==="super_admin")}),{headers:{"Content-Type":"application/json"}});
   42	  } catch(error) {
   43	    console.error("Operations data failed",error);
   44	    return new Response(superjson.stringify({error:"Unable to load operations data"}),{status:401,headers:{"Content-Type":"application/json"}});
   45	  }
   46	}
   47	

