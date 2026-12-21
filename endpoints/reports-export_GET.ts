import superjson from "superjson";
import { db } from "../helpers/db";
import { getServerUserSession } from "../helpers/getServerUserSession";
import { getHttpErrorStatus } from "../helpers/httpErrors";

const reportQueries: Record<string, () => Promise<any[]>> = {
  customers: () => db.selectFrom("customers").selectAll().orderBy("createdAt", "desc").execute(),
  staff: () => db.selectFrom("users").select(["id", "accountCode", "displayName", "email", "phone", "address", "role", "createdAt"]).orderBy("createdAt", "desc").execute(),
  engineers: () => db.selectFrom("users").select(["id", "accountCode", "displayName", "email", "phone", "address", "createdAt"]).where("role", "=", "engineer").orderBy("displayName").execute(),
  requests: () => db.selectFrom("serviceRequests").selectAll().orderBy("createdAt", "desc").execute(),
  tasks: () => db.selectFrom("tasks").selectAll().orderBy("createdAt", "desc").execute(),
  contracts: () => db.selectFrom("contracts").selectAll().orderBy("createdAt", "desc").execute(),
  projects: () => db.selectFrom("projects").selectAll().orderBy("createdAt", "desc").execute(),
  assets: () => db.selectFrom("assets").selectAll().orderBy("createdAt", "desc").execute(),
  subscriptions: () => db.selectFrom("dataSubscriptions").selectAll().orderBy("createdAt", "desc").execute(),
  invoices: () => db.selectFrom("serviceInvoices").selectAll().orderBy("createdAt", "desc").execute(),
  invoice_items: () => db.selectFrom("serviceInvoiceItems").selectAll().orderBy("createdAt", "desc").execute(),
  receipts: () => db.selectFrom("serviceReceipts").selectAll().orderBy("createdAt", "desc").execute(),
  costs: () => db.selectFrom("businessCosts").selectAll().orderBy("incurredOn", "desc").execute(),
  notifications: () => db.selectFrom("notificationLogs").selectAll().orderBy("createdAt", "desc").execute(),
  audit: () => db.selectFrom("auditLogs").selectAll().orderBy("createdAt", "desc").execute(),
  service_categories: () => db.selectFrom("serviceCategories").selectAll().orderBy("name").execute(),
  sla_policies: () => db.selectFrom("slaPolicies").selectAll().orderBy("name").execute(),
  project_milestones: () => db.selectFrom("projectMilestones").selectAll().orderBy("createdAt", "desc").execute(),
  homepage_ads: () => db.selectFrom("homepageGallery").selectAll().orderBy("sortOrder").execute(),
  completion_confirmations: () => db.selectFrom("serviceCompletionConfirmations").select(["id", "requestId", "taskId", "customerId", "status", "feedback", "respondedAt", "createdAt"]).orderBy("createdAt", "desc").execute(),
  change_requests: () => db.selectFrom("dataChangeRequests").selectAll().orderBy("createdAt", "desc").execute(),
  notification_dispatches: () => db.selectFrom("notificationDispatches").selectAll().orderBy("scheduledFor", "desc").execute(),
};

function csvCell(value: unknown) {
  let text = value instanceof Date ? value.toISOString() : value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
  if (/^[=+@\-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export async function handle(request: Request) {
  try {
    const { user } = await getServerUserSession(request);
    if (user.role !== "admin" && user.role !== "super_admin") return new Response(superjson.stringify({ error: "Administrator access required" }), { status: 403 });
    const type = new URL(request.url).searchParams.get("type") || "summary";
    const engineerId = new URL(request.url).searchParams.get("engineerId");
    let rows: any[];
    if (type === "tasks_by_engineer") {
      let q = db.selectFrom("tasks as t").leftJoin("users as u", "u.id", "t.assignedTo").leftJoin("serviceRequests as r", "r.id", "t.requestId").select(["t.id", "t.title", "t.description", "t.status", "t.createdAt", "t.dueAt", "t.completedAt", "t.assignedTo", "u.displayName as engineerName", "u.email as engineerEmail", "r.reference as requestReference"]);
      if (engineerId) q = q.where("t.assignedTo", "=", engineerId);
      rows = await q.orderBy("t.createdAt", "desc").execute();
    } else if (type === "sla_report") {
      rows = await db.selectFrom("serviceRequests as r").leftJoin("slaPolicies as p", "p.id", "r.slaPolicyId").leftJoin("users as u", "u.id", "r.assignedTo").select(["r.id", "r.reference", "r.title", "r.priority", "r.status", "r.createdAt", "r.responseDueAt", "r.resolutionDueAt", "r.resolvedAt", "p.name as slaPolicy", "p.responseMinutes", "p.resolutionMinutes", "u.displayName as engineerName"]).orderBy("r.createdAt", "desc").execute();
    } else {
      const query = reportQueries[type];
      if (!query) return new Response(superjson.stringify({ error: "Unknown report category" }), { status: 400 });
      rows = await query();
    }
    const from = new URL(request.url).searchParams.get("from");
    const to = new URL(request.url).searchParams.get("to");
    const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : null;
    const toDate = to ? new Date(`${to}T23:59:59.999Z`) : null;
    if ((from && Number.isNaN(fromDate!.getTime())) || (to && Number.isNaN(toDate!.getTime()))) return new Response(superjson.stringify({ error: "Invalid report date range." }), { status: 400 });
    if (fromDate && toDate && fromDate > toDate) return new Response(superjson.stringify({ error: "Start date must be on or before end date." }), { status: 400 });
    if (fromDate || toDate) {
      const dateFields = ["createdAt", "incurredOn", "renewalDate", "scheduledFor", "startDate", "respondedAt"];
      rows = rows.filter(row => {
        const field = dateFields.find(key => row[key] != null);
        if (!field) return false;
        const date = new Date(row[field]);
        if (Number.isNaN(date.getTime())) return false;
        return (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
      });
    }
    if (new URL(request.url).searchParams.get("format") === "json") return new Response(superjson.stringify({ type, rows, from, to }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
    const csv = [columns.map(csvCell).join(","), ...rows.map(row => columns.map(column => csvCell(row[column])).join(","))].join("\r\n");
    const date = new Date().toISOString().slice(0, 10);
    return new Response("\uFEFF" + csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="soft-information-technology-${type}-${date}.csv"`, "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Report export failed", error);
    return new Response(superjson.stringify({ error: error instanceof Error ? error.message : "Unable to export report." }), { status: getHttpErrorStatus(error), headers: { "Content-Type": "application/json" } });
  }
}
   81