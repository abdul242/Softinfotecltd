import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, BatteryCharging, Camera, Laptop, Save, Wrench } from "lucide-react";
import superjson from "superjson";
import { getProductCatalog } from "../endpoints/products_GET.schema";
import type {
  CatalogProduct,
  ProductAvailability,
  ProductCategory,
  ProductCatalogResponse,
  SalesEnquiry,
  SalesEnquiryStatus,
  SolutionService,
} from "../helpers/commercialTypes";
import styles from "./AdminCommercial.module.css";

type Tab = "products" | "categories" | "services" | "enquiries";
type ProductDraft = {
  id: string | null;
  categoryId: string;
  name: string;
  description: string;
  specifications: string;
  imageUrl: string;
  imageAlt: string;
  price: string;
  availability: ProductAvailability;
  stockQuantity: string;
  published: boolean;
  sortOrder: string;
};
type CategoryDraft = {
  id: string | null;
  name: string;
  description: string;
  imageUrl: string;
  sortOrder: string;
};
type ServiceDraft = {
  id: string | null;
  name: string;
  description: string;
  iconKey: string;
  sortOrder: string;
};
type SalesUserDraft = { name: string; email: string; phone: string; address: string };

const emptyProduct: ProductDraft = {
  id: null, categoryId: "", name: "", description: "", specifications: "{}",
  imageUrl: "", imageAlt: "", price: "", availability: "quote_only",
  stockQuantity: "", published: false, sortOrder: "0",
};
const emptyCategory: CategoryDraft = { id: null, name: "", description: "", imageUrl: "", sortOrder: "0" };
const emptyService: ServiceDraft = { id: null, name: "", description: "", iconKey: "wrench", sortOrder: "0" };
const emptySalesUser: SalesUserDraft = { name: "", email: "", phone: "", address: "" };
const statuses: SalesEnquiryStatus[] = ["new", "contacted", "quotation_sent", "negotiation", "won", "lost"];
const statusLabel = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const iconByKey = {
  battery: BatteryCharging,
  camera: Camera,
  laptop: Laptop,
  network: Network,
  consultancy: Wrench,
  wrench: Wrench,
};

async function fetchEnquiries() {
  const response = await fetch("/_api/sales-enquiries");
  const data = superjson.parse<{ error?: string; enquiries: SalesEnquiry[]; salesStaff: Array<{ id: number; displayName: string; email: string }>; summary: Record<string, number> }>(await response.text());
  if (!response.ok) throw new Error(data.error || "Unable to load sales enquiries.");
  return data;
}

async function saveRecord(payload: Record<string, unknown>) {
  const response = await fetch("/_api/products-manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: superjson.stringify(payload),
  });
  const data = superjson.parse<{ error?: string }>(await response.text());
  if (!response.ok) throw new Error(data.error || "Unable to save catalogue changes.");
  return data;
}

async function updateEnquiry(payload: Record<string, unknown>) {
  const response = await fetch("/_api/sales-enquiries-manage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: superjson.stringify(payload),
  });
  const data = superjson.parse<{ error?: string }>(await response.text());
  if (!response.ok) throw new Error(data.error || "Unable to update enquiry.");
  return data;
}

function readSpecifications(value: string): Record<string, string> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Specifications must be a JSON object.");
  }
  if (!Object.values(parsed).every((item) => typeof item === "string")) {
    throw new Error("Each product specification value must be text.");
  }
  return parsed as Record<string, string>;
}

function productDraft(product: CatalogProduct): ProductDraft {
  return {
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    description: product.description,
    specifications: JSON.stringify(product.specifications, null, 2),
    imageUrl: product.imageUrl || "",
    imageAlt: product.imageAlt || "",
    price: product.price || "",
    availability: product.availability,
    stockQuantity: product.stockQuantity === null ? "" : String(product.stockQuantity),
    published: product.published,
    sortOrder: String(product.sortOrder),
  };
}

function categoryDraft(category: ProductCategory): CategoryDraft {
  return {
    id: category.id,
    name: category.name,
    description: category.description || "",
    imageUrl: category.imageUrl || "",
    sortOrder: String(category.sortOrder),
  };
}

function serviceDraft(service: SolutionService): ServiceDraft {
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    iconKey: service.iconKey,
    sortOrder: String(service.sortOrder),
  };
}

export default function AdminCommercial({ isAdmin, userId }: { isAdmin: boolean; userId: number }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>(isAdmin ? "products" : "enquiries");
  const [product, setProduct] = useState<ProductDraft>(emptyProduct);
  const [category, setCategory] = useState<CategoryDraft>(emptyCategory);
  const [service, setService] = useState<ServiceDraft>(emptyService);
  const [salesUser, setSalesUser] = useState<SalesUserDraft>(emptySalesUser);
  const [notice, setNotice] = useState("");
  const [createdSalesAccount, setCreatedSalesAccount] = useState("");
  const [enquiryEdits, setEnquiryEdits] = useState<Record<string, { status: SalesEnquiryStatus; quotedAmount: string; salesNotes: string }>>({});
  useEffect(() => {
    setTab(isAdmin ? "products" : "enquiries");
  }, [isAdmin]);
  const catalogQuery = useQuery({
    queryKey: ["commercial-catalog", "manage"],
    queryFn: () => getProductCatalog({ cache: "no-store" }, "manage"),
    enabled: isAdmin,
    staleTime: 0,
  });
  const catalogueMutation = useMutation({
    mutationFn: saveRecord,
    onSuccess: () => {
      setNotice("Catalogue changes saved.");
      setProduct(emptyProduct);
      setCategory(emptyCategory);
      setService(emptyService);
      queryClient.invalidateQueries({ queryKey: ["commercial-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["public-catalog"] });
    },
  });
  const imageUploadMutation = useMutation({
    mutationFn: async (input: { file: File; target: "product" | "category" }) => {
      if (input.file.size > 15 * 1024 * 1024) throw new Error("Images must be 15 MB or smaller.");
      if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(input.file.type)) {
        throw new Error("Choose a JPG, PNG, WebP or AVIF image.");
      }
      const response = await fetch("/_api/catalog-image-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: superjson.stringify({
          fileName: input.file.name,
          contentType: input.file.type,
          sizeBytes: input.file.size,
        }),
      });
      const data = superjson.parse<{ error?: string; uploadUrl: string; headers: Record<string, string>; publicUrl: string }>(await response.text());
      if (!response.ok) throw new Error(data.error || "Unable to prepare image upload.");
      const uploadResponse = await fetch(data.uploadUrl, {
        method: "PUT",
        headers: data.headers,
        body: input.file,
      });
      if (!uploadResponse.ok) throw new Error(`Image upload failed (${uploadResponse.status}).`);
      return { target: input.target, publicUrl: data.publicUrl };
    },
    onSuccess: ({ target, publicUrl }) => {
      if (target === "product") setProduct((current) => ({ ...current, imageUrl: publicUrl }));
      else setCategory((current) => ({ ...current, imageUrl: publicUrl }));
      setNotice("Image uploaded. Save the catalogue entry to publish the change.");
    },
  });
  const enquiriesQuery = useQuery({
    queryKey: ["sales-enquiries", isAdmin ? "all" : `assigned-${userId}`],
    queryFn: fetchEnquiries,
  });
  const enquiryMutation = useMutation({
    mutationFn: updateEnquiry,
    onSuccess: () => {
      setNotice("Enquiry updated.");
      queryClient.invalidateQueries({ queryKey: ["sales-enquiries"] });
    },
  });
  const salesAccountMutation = useMutation({
    mutationFn: async (input: SalesUserDraft) => {
      const response = await fetch("/_api/admin-onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: superjson.stringify({ ...input, accountType: "sales" }),
      });
      const data = superjson.parse<{ error?: string; accountId: string; temporaryPassword: string; emailSent: boolean; emailNotice?: string | null }>(await response.text());
      if (!response.ok) throw new Error(data.error || "Unable to create sales account.");
      return data;
    },
    onSuccess: (data) => {
      setCreatedSalesAccount(`Sales account ${data.accountId} created. Temporary password: ${data.temporaryPassword}. ${data.emailSent ? "Account details were emailed." : data.emailNotice || "Email delivery was not confirmed."}`);
      setSalesUser(emptySalesUser);
      queryClient.invalidateQueries({ queryKey: ["sales-enquiries"] });
    },
  });
  const catalog: ProductCatalogResponse | undefined = catalogQuery.data;
  const enquiries = enquiriesQuery.data?.enquiries ?? [];
  const summary = enquiriesQuery.data?.summary ?? {};
  const salesStaff = enquiriesQuery.data?.salesStaff ?? [];
  const activeCategories = useMemo(() => (catalog?.categories ?? []).filter((item) => item.active), [catalog?.categories]);
  const submitProduct = (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const payload = {
        action: product.id ? "product.update" : "product.create",
        ...(product.id ? { id: product.id } : {}),
        categoryId: product.categoryId,
        name: product.name,
        description: product.description,
        specifications: readSpecifications(product.specifications),
        imageUrl: product.imageUrl || null,
        imageAlt: product.imageAlt || null,
        price: product.price.trim() ? Number(product.price) : null,
        availability: product.availability,
        stockQuantity: product.stockQuantity.trim() ? Number(product.stockQuantity) : null,
        published: product.published,
        currency: "NGN",
        sortOrder: Number(product.sortOrder) || 0,
      };
      if (payload.price !== null && !Number.isFinite(payload.price)) throw new Error("Enter a valid price.");
      catalogueMutation.mutate(payload);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Please check product specifications.");
    }
  };

  const submitCategory = (event: React.FormEvent) => {
    event.preventDefault();
    catalogueMutation.mutate({
      action: category.id ? "category.update" : "category.create",
      ...(category.id ? { id: category.id } : {}),
      name: category.name,
      description: category.description || null,
      imageUrl: category.imageUrl || null,
      sortOrder: Number(category.sortOrder) || 0,
    });
  };

  const submitService = (event: React.FormEvent) => {
    event.preventDefault();
    catalogueMutation.mutate({
      action: service.id ? "service.update" : "service.create",
      ...(service.id ? { id: service.id } : {}),
      name: service.name,
      description: service.description,
      iconKey: service.iconKey,
      sortOrder: Number(service.sortOrder) || 0,
    });
  };

  const archive = (action: string, id: string, label: string) => {
    if (window.confirm(`Archive ${label}? It will no longer appear on the public website.`)) {
      catalogueMutation.mutate({ action, id });
    }
  };

  const editFor = (enquiry: SalesEnquiry) =>
    enquiryEdits[enquiry.id] ?? {
      status: enquiry.status,
      quotedAmount: enquiry.quotedAmount || "",
      salesNotes: enquiry.salesNotes || "",
    };

  const changeEnquiry = (enquiry: SalesEnquiry, patch: Partial<{ status: SalesEnquiryStatus; quotedAmount: string; salesNotes: string }>) =>
    setEnquiryEdits((current) => ({ ...current, [enquiry.id]: { ...editFor(enquiry), ...patch } }));

  const saveEnquiry = (enquiry: SalesEnquiry) => {
    const edit = editFor(enquiry);
    const quotedAmount = edit.quotedAmount.trim() ? Number(edit.quotedAmount) : null;
    if (quotedAmount !== null && (!Number.isFinite(quotedAmount) || quotedAmount < 0)) {
      setNotice("Enter a valid quotation amount.");
      return;
    }
    enquiryMutation.mutate({
      id: enquiry.id,
      status: edit.status,
      quotedAmount,
      salesNotes: edit.salesNotes || null,
    });
  };

  const assignEnquiry = (enquiry: SalesEnquiry, value: string) =>
    enquiryMutation.mutate({ id: enquiry.id, assignedTo: value ? Number(value) : null });

  const showError = (error: unknown) => error instanceof Error ? error.message : "Unable to load data.";

  return (
    <div className={styles.workspace}>
      <div className={styles.intro}>
        <div>
          <span>COMMERCIAL WORKSPACE</span>
          <h2>Products, services and sales enquiries</h2>
          <p>Manage published catalogue information and follow every website lead through to an outcome.</p>
        </div>
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Commercial workspace sections">
        {isAdmin && (["products", "categories", "services"] as const).map((item) => (
          <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>
            {statusLabel(item)}
          </button>
        ))}
        <button type="button" role="tab" aria-selected={tab === "enquiries"} onClick={() => setTab("enquiries")}>
          Sales enquiries
        </button>
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {catalogueMutation.isError && <p className={styles.error} role="alert">{showError(catalogueMutation.error)}</p>}
      {imageUploadMutation.isError && <p className={styles.error} role="alert">{showError(imageUploadMutation.error)}</p>}
      {enquiryMutation.isError && <p className={styles.error} role="alert">{showError(enquiryMutation.error)}</p>}
      {salesAccountMutation.isError && <p className={styles.error} role="alert">{showError(salesAccountMutation.error)}</p>}
      {isAdmin && catalogQuery.isLoading && <p className={styles.loading}>Loading catalogue…</p>}
      {isAdmin && catalogQuery.isError && <p className={styles.error} role="alert">{showError(catalogQuery.error)}</p>}

      {isAdmin && tab === "products" && (
        <div className={styles.panel}>
          <div className={styles.panelHead}><h3>{product.id ? "Edit product" : "Add a product"}</h3><span>Products remain private until published.</span></div>
          <form className={styles.form} onSubmit={submitProduct}>
            <label>Product name<input required minLength={2} maxLength={160} value={product.name} onChange={(event) => setProduct({ ...product, name: event.target.value })} /></label>
            <label>Category<select required value={product.categoryId} onChange={(event) => setProduct({ ...product, categoryId: event.target.value })}><option value="">Select category</option>{activeCategories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className={styles.full}>Description<textarea required minLength={5} maxLength={3000} value={product.description} onChange={(event) => setProduct({ ...product, description: event.target.value })} /></label>
            <label>Price in NGN (optional)<input type="number" min="0" step="0.01" value={product.price} onChange={(event) => setProduct({ ...product, price: event.target.value })} /></label>
            <label>Availability<select value={product.availability} onChange={(event) => setProduct({ ...product, availability: event.target.value as ProductAvailability })}><option value="quote_only">Request a quote</option><option value="in_stock">In stock</option><option value="out_of_stock">Out of stock</option><option value="pre_order">Pre-order</option></select></label>
            <label>Stock quantity (optional)<input type="number" min="0" step="1" value={product.stockQuantity} onChange={(event) => setProduct({ ...product, stockQuantity: event.target.value })} /></label>
            <label>Display order<input type="number" min="0" max="100000" step="1" value={product.sortOrder} onChange={(event) => setProduct({ ...product, sortOrder: event.target.value })} /></label>
            <label>Image URL<input type="text" inputMode="url" maxLength={2000} value={product.imageUrl} onChange={(event) => setProduct({ ...product, imageUrl: event.target.value })} /></label>
            <label>Upload product image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={imageUploadMutation.isPending} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) imageUploadMutation.mutate({ file, target: "product" }); event.currentTarget.value = ""; }} />{imageUploadMutation.isPending && <small>Uploading image…</small>}</label>
            <label>Image description<input maxLength={300} value={product.imageAlt} onChange={(event) => setProduct({ ...product, imageAlt: event.target.value })} /></label>
            <label className={styles.full}>Specifications (JSON object; text values)<textarea rows={4} value={product.specifications} onChange={(event) => setProduct({ ...product, specifications: event.target.value })} /></label>
            <label className={styles.checkbox}><input type="checkbox" checked={product.published} onChange={(event) => setProduct({ ...product, published: event.target.checked })} /> Publish on the public website</label>
            <div className={styles.formActions}><button type="submit" disabled={catalogueMutation.isPending || imageUploadMutation.isPending || !activeCategories.length}><Save size={15} />{catalogueMutation.isPending ? "Saving…" : product.id ? "Save product" : "Add product"}</button>{product.id && <button type="button" onClick={() => setProduct(emptyProduct)}>Cancel edit</button>}</div>
          </form>
          <div className={styles.tableWrap}><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Availability</th><th>Published</th><th>Actions</th></tr></thead><tbody>
            {(catalog?.products ?? []).map((item) => <tr key={item.id}><td><b>{item.name}</b><small>{item.active ? "Active" : "Archived"}</small></td><td>{item.categoryName}</td><td>{item.price === null ? "Request a quote" : `${item.currency} ${Number(item.price).toLocaleString("en-NG")}`}</td><td>{statusLabel(item.availability)}</td><td>{item.published ? "Yes" : "No"}</td><td><button type="button" onClick={() => setProduct(productDraft(item))}>Edit</button>{item.active && <button type="button" onClick={() => archive("product.archive", item.id, item.name)}><Archive size={14} /> Archive</button>}</td></tr>)}
            {!catalogQuery.isLoading && !catalogQuery.isError && (catalog?.products.length ?? 0) === 0 && <tr><td colSpan={6}>No products yet. Add accurate product details to publish your catalogue.</td></tr>}
          </tbody></table></div>
        </div>
      )}

      {isAdmin && tab === "categories" && (
        <div className={styles.panel}>
          <div className={styles.panelHead}><h3>{category.id ? "Edit category" : "Add a category"}</h3><span>Categories are configurable; archived categories are hidden publicly.</span></div>
          <form className={styles.form} onSubmit={submitCategory}>
            <label>Category name<input required maxLength={120} value={category.name} onChange={(event) => setCategory({ ...category, name: event.target.value })} /></label>
            <label>Image URL<input type="text" inputMode="url" maxLength={2000} value={category.imageUrl} onChange={(event) => setCategory({ ...category, imageUrl: event.target.value })} /></label>
            <label>Upload category image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={imageUploadMutation.isPending} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) imageUploadMutation.mutate({ file, target: "category" }); event.currentTarget.value = ""; }} />{imageUploadMutation.isPending && <small>Uploading image…</small>}</label>
            <label>Display order<input type="number" min="0" max="100000" step="1" value={category.sortOrder} onChange={(event) => setCategory({ ...category, sortOrder: event.target.value })} /></label>
            <label className={styles.full}>Description<textarea maxLength={1000} value={category.description} onChange={(event) => setCategory({ ...category, description: event.target.value })} /></label>
            <div className={styles.formActions}><button type="submit" disabled={catalogueMutation.isPending || imageUploadMutation.isPending}><Save size={15} />{category.id ? "Save category" : "Add category"}</button>{category.id && <button type="button" onClick={() => setCategory(emptyCategory)}>Cancel edit</button>}</div>
          </form>
          <div className={styles.tableWrap}><table><thead><tr><th>Category</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead><tbody>{(catalog?.categories ?? []).map((item) => <tr key={item.id}><td><b>{item.name}</b></td><td>{item.description || "—"}</td><td>{item.active ? "Active" : "Archived"}</td><td><button type="button" onClick={() => setCategory(categoryDraft(item))}>Edit / restore</button>{item.active && <button type="button" onClick={() => archive("category.archive", item.id, item.name)}><Archive size={14} /> Archive</button>}</td></tr>)}</tbody></table></div>
        </div>
      )}

      {isAdmin && tab === "services" && (
        <div className={styles.panel}>
          <div className={styles.panelHead}><h3>{service.id ? "Edit service" : "Add a service"}</h3><span>Service enquiries are kept separate from product requests.</span></div>
          <form className={styles.form} onSubmit={submitService}>
            <label>Service name<input required maxLength={160} value={service.name} onChange={(event) => setService({ ...service, name: event.target.value })} /></label>
            <label>Icon<select value={service.iconKey} onChange={(event) => setService({ ...service, iconKey: event.target.value })}>{["battery", "camera", "laptop", "network", "consultancy", "wrench"].map((key) => <option key={key} value={key}>{statusLabel(key)}</option>)}</select></label>
            <label>Display order<input type="number" min="0" max="100000" step="1" value={service.sortOrder} onChange={(event) => setService({ ...service, sortOrder: event.target.value })} /></label>
            <label className={styles.full}>Description<textarea required minLength={5} maxLength={2000} value={service.description} onChange={(event) => setService({ ...service, description: event.target.value })} /></label>
            <div className={styles.formActions}><button type="submit" disabled={catalogueMutation.isPending}><Save size={15} />{service.id ? "Save service" : "Add service"}</button>{service.id && <button type="button" onClick={() => setService(emptyService)}>Cancel edit</button>}</div>
          </form>
          <div className={styles.tableWrap}><table><thead><tr><th>Service</th><th>Description</th><th>Status</th><th>Actions</th></tr></thead><tbody>{(catalog?.services ?? []).map((item) => { const Icon = iconByKey[item.iconKey as keyof typeof iconByKey] || Wrench; return <tr key={item.id}><td><b><Icon size={15} /> {item.name}</b></td><td>{item.description}</td><td>{item.active ? "Active" : "Archived"}</td><td><button type="button" onClick={() => setService(serviceDraft(item))}>Edit / restore</button>{item.active && <button type="button" onClick={() => archive("service.archive", item.id, item.name)}><Archive size={14} /> Archive</button>}</td></tr>; })}</tbody></table></div>
        </div>
      )}

      {tab === "enquiries" && (
        <div className={styles.panel}>
          {isAdmin && <form className={styles.form} onSubmit={(event) => { event.preventDefault(); salesAccountMutation.mutate(salesUser); }}>
            <div className={styles.full}><h3>Create a sales account</h3><p className={styles.helper}>Only administrators can create sales users. New users receive a temporary password and must change it at sign-in.</p></div>
            <label>Full name<input required minLength={2} maxLength={160} value={salesUser.name} onChange={(event) => setSalesUser({ ...salesUser, name: event.target.value })} /></label>
            <label>Email<input required type="email" maxLength={200} value={salesUser.email} onChange={(event) => setSalesUser({ ...salesUser, email: event.target.value })} /></label>
            <label>Phone<input required type="tel" minLength={7} maxLength={40} value={salesUser.phone} onChange={(event) => setSalesUser({ ...salesUser, phone: event.target.value })} /></label>
            <label>Address<input required minLength={5} maxLength={500} value={salesUser.address} onChange={(event) => setSalesUser({ ...salesUser, address: event.target.value })} /></label>
            <div className={styles.formActions}><button type="submit" disabled={salesAccountMutation.isPending}><Plus size={15} />{salesAccountMutation.isPending ? "Creating account…" : "Create sales account"}</button></div>
          </form>}
          {createdSalesAccount && <p className={styles.notice} role="status">{createdSalesAccount}<button type="button" onClick={() => setCreatedSalesAccount("")}>Dismiss</button></p>}
          <div className={styles.metrics}><article><span>Total leads</span><b>{summary.total ?? 0}</b></article><article><span>New</span><b>{summary.new ?? 0}</b></article><article><span>Won</span><b>{summary.won ?? 0}</b></article><article><span>Conversion</span><b>{summary.conversionRate ?? 0}%</b></article></div>
          {enquiriesQuery.isLoading && <p className={styles.loading}>Loading enquiries…</p>}
          {enquiriesQuery.isError && <p className={styles.error} role="alert">{showError(enquiriesQuery.error)}</p>}
          {!enquiriesQuery.isLoading && !enquiriesQuery.isError && !enquiries.length && <p className={styles.empty}>No sales enquiries have been received.</p>}
          {enquiries.length > 0 && <div className={styles.tableWrap}><table><thead><tr><th>Enquiry</th><th>Contact</th><th>Requirements</th><th>Progress</th></tr></thead><tbody>
            {enquiries.map((item) => {
              const edit = editFor(item);
              return <tr key={item.id}>
                <td><b>{item.reference}</b><small>{item.interestLabel} · {item.interestType}</small><small>{new Date(item.createdAt).toLocaleDateString("en-NG")}</small></td>
                <td><b>{item.contactName}</b><small>{item.phone}</small><small>{item.email}</small>{item.organization && <small>{item.organization}</small>}<small>Prefers {item.preferredContactMethod}</small></td>
                <td className={styles.requirements}>{item.requirements}</td>
                <td className={styles.progress}>
                  <label>Status<select value={edit.status} onChange={(event) => changeEnquiry(item, { status: event.target.value as SalesEnquiryStatus })}>{statuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
                  <label>Quote amount (NGN)<input type="number" min="0" step="0.01" value={edit.quotedAmount} onChange={(event) => changeEnquiry(item, { quotedAmount: event.target.value })} /></label>
                  <label>Sales notes<textarea rows={2} maxLength={3000} value={edit.salesNotes} onChange={(event) => changeEnquiry(item, { salesNotes: event.target.value })} /></label>
                  {isAdmin && <label>Assigned to<select value={item.assignedTo ?? ""} onChange={(event) => assignEnquiry(item, event.target.value)}><option value="">Unassigned</option>{salesStaff.map((staff) => <option key={staff.id} value={staff.id}>{staff.displayName}</option>)}</select></label>}
                  <button type="button" onClick={() => saveEnquiry(item)} disabled={enquiryMutation.isPending}><Save size={14} /> Save lead</button>
                </td>
              </tr>;
            })}
          </tbody></table></div>}
        </div>
      )}
    </div>
  );
}
