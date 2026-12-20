import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const reportQueries: Record<string, () => Promise<any[]>> = {
  customers: () => db.selectFrom("customers").selectAll().orderBy("createdAt", "desc").execute(),
  staff: () => db.selectFrom("users").select(["id", "accountCode", "displayName", "email", "phone", "address", "role", "createdAt"]).orderBy("createdAt", "desc").execute(),
  engineers: () => db.selectFrom("users").select(["id", "accountCode", "displayName", "email", "phone", "address", "createdAt"]).where("role", "=", "engineer").orderBy("displayName").execute(),
   10	  requests: () => db.selectFrom("serviceRequests").selectAll().orderBy("createdAt", "desc").execute(),
   11	  tasks: () => db.selectFrom("tasks").selectAll().orderBy("createdAt", "desc").execute(),
   12	  contracts: () => db.selectFrom("contracts").selectAll().orderBy("createdAt", "desc").execute(),
   13	  projects: () => db.selectFrom("projects").selectAll().orderBy("createdAt", "desc").execute(),
   14	  assets: () => db.selectFrom("assets").selectAll().orderBy("createdAt", "desc").execute(),
   15	  subscriptions: () => db.selectFrom("dataSubscriptions").selectAll().orderBy("createdAt", "desc").execute(),
   16	  invoices: () => db.selectFrom("serviceInvoices").selectAll().orderBy("createdAt", "desc").execute(),
   17	  invoice_items: () => db.selectFrom("serviceInvoiceItems").selectAll().orderBy("createdAt", "desc").execute(),
   18	  receipts: () => db.selectFrom("serviceReceipts").selectAll().orderBy("createdAt", "desc").execute(),
   19	  costs: () => db.selectFrom("businessCosts").selectAll().orderBy("incurredOn", "desc").execute(),
   20	  notifications: () => db.selectFrom("notificationLogs").selectAll().orderBy("createdAt", "desc").execute(),
   21	  audit: () => db.selectFrom("auditLogs").selectAll().orderBy("createdAt", "desc").execute(),
   22	  service_categories: () => db.selectFrom("serviceCategories").selectAll().orderBy("name").execute(),
   23	  sla_policies: () => db.selectFrom("slaPolicies").selectAll().orderBy("name").execute(),
   24	  project_milestones: () => db.selectFrom("projectMilestones").selectAll().orderBy("createdAt", "desc").execute(),
   25	  homepage_ads: () => db.selectFrom("homepageGallery").selectAll().orderBy("sortOrder").execute(),
   26	  completion_confirmations: () => db.selectFrom("serviceCompletionConfirmations").select(["id", "requestId", "taskId", "customerId", "status", "feedback", "respondedAt", "createdAt"]).orderBy("createdAt", "desc").execute(),
   27	  change_requests: () => db.selectFrom("dataChangeRequests").selectAll().orderBy("createdAt", "desc").execute(),
   28	  notification_dispatches: () => db.selectFrom("notificationDispatches").selectAll().orderBy("scheduledFor", "desc").execute(),
   29	};
   30	
   31	function csvCell(value: unknown) {
   32	  let text = value instanceof Date ? value.toISOString() : value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
   33	  if (/^[=+@\-]/.test(text)) text = "'" + text;
   34	  return '"' + text.replace(/"/g, '""') + '"';
   35	}
   36	
   37	export async function handle(request: Request) {
   38	  try {
   39	    const { user } = await getServerUserSession(request);
   40	    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
   41	    const type = new URL(request.url).searchParams.get("type") || "summary";
   42	    const engineerId = new URL(request.url).searchParams.get("engineerId");
   43	    let rows: any[];
   44	    if (type === "tasks_by_engineer") {
   45	      let q = db.selectFrom("tasks as t").leftJoin("users as u", "u.id", "t.assignedTo").leftJoin("serviceRequests as r", "r.id", "t.requestId").select(["t.id", "t.title", "t.description", "t.status", "t.createdAt", "t.dueAt", "t.completedAt", "t.assignedTo", "u.displayName as engineerName", "u.email as engineerEmail", "r.reference as requestReference"]);
   46	      if (engineerId) q = q.where("t.assignedTo", "=", engineerId);
   47	      rows = await q.orderBy("t.createdAt", "desc").execute();
   48	    } else if (type === "sla_report") {
   49	      rows = await db.selectFrom("serviceRequests as r").leftJoin("slaPolicies as p", "p.id", "r.slaPolicyId").leftJoin("users as u", "u.id", "r.assignedTo").select(["r.id", "r.reference", "r.title", "r.priority", "r.status", "r.createdAt", "r.responseDueAt", "r.resolutionDueAt", "r.resolvedAt", "p.name as slaPolicy", "p.responseMinutes", "p.resolutionMinutes", "u.displayName as engineerName"]).orderBy("r.createdAt", "desc").execute();
   50	    } else {
   51	      const query = reportQueries[type];
   52	      if (!query) return new Response(superjson.stringify({ error: "Unknown report category" }), { status: 400 });
   53	      rows = await query();
   54	    }
   55	    const from = new URL(request.url).searchParams.get("from");
   56	    const to = new URL(request.url).searchParams.get("to");
   57	    const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : null;
   58	    const toDate = to ? new Date(`${to}T23:59:59.999Z`) : null;
   59	    if ((from && Number.isNaN(fromDate!.getTime())) || (to && Number.isNaN(toDate!.getTime()))) return new Response(superjson.stringify({ error: "Invalid report date range." }), { status: 400 });
   60	    if (fromDate && toDate && fromDate > toDate) return new Response(superjson.stringify({ error: "Start date must be on or before end date." }), { status: 400 });
   61	    if (fromDate || toDate) {
   62	      const dateFields = ["createdAt", "incurredOn", "renewalDate", "scheduledFor", "startDate", "respondedAt"];
   63	      rows = rows.filter(row => {
   64	        const field = dateFields.find(key => row[key] != null);
   65	        if (!field) return false;
   66	        const date = new Date(row[field]);
   67	        if (Number.isNaN(date.getTime())) return false;
   68	        return (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
   69	      });
   70	    }
   71	    if (new URL(request.url).searchParams.get("format") === "json") return new Response(superjson.stringify({ type, rows, from, to }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
   72	    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
   73	    const csv = [columns.map(csvCell).join(","), ...rows.map(row => columns.map(column => csvCell(row[column])).join(","))].join("\r\n");
   74	    const date = new Date().toISOString().slice(0, 10);
   75	    return new Response("\uFEFF" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="soft-information-technology-${type}-${date}.csv"`, "Cache-Control": "no-store" } });
   76	  } catch (error) {
   77	    console.error("Report export failed", error);
   78	    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to export report." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
   79	  }
   80	}
   81