export type ProductAvailability =
  | "in_stock"
  | "out_of_stock"
  | "pre_order"
  | "quote_only";

export type ProductCategory = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  active: boolean;
};

export type CatalogProduct = {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  slug: string;
  description: string;
  specifications: Record<string, string>;
  imageUrl: string | null;
  imageAlt: string | null;
  price: string | null;
  currency: string;
  availability: ProductAvailability;
  stockQuantity: number | null;
  sortOrder: number;
  active: boolean;
  published: boolean;
};

export type SolutionService = {
  id: string;
  name: string;
  slug: string;
  description: string;
  iconKey: string;
  sortOrder: number;
  active: boolean;
};

export type ProductCatalogResponse = {
  categories: ProductCategory[];
  products: CatalogProduct[];
  services: SolutionService[];
};

export type SalesEnquiryStatus =
  | "new"
  | "contacted"
  | "quotation_sent"
  | "negotiation"
  | "won"
  | "lost";

export type SalesEnquiry = {
  id: string;
  reference: string;
  contactName: string;
  phone: string;
  email: string;
  organization: string | null;
  interestType: "product" | "service" | "project" | "general";
  interestLabel: string;
  productId: string | null;
  productName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  serviceId: string | null;
  serviceName: string | null;
  requirements: string;
  preferredContactMethod: "phone" | "email" | "whatsapp";
  status: SalesEnquiryStatus;
  quotedAmount: string | null;
  salesNotes: string | null;
  assignedTo: number | null;
  assigneeName: string | null;
  createdAt: Date;
  updatedAt: Date;
};
