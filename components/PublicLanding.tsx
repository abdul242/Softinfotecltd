import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  BatteryCharging,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Laptop,
  Menu,
  MessageCircle,
  MonitorCog,
  Network,
  ShieldCheck,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import styles from "./PublicLanding.module.css";
import { isSafeExternalUrl } from "../helpers/isSafeExternalUrl";
import { postSalesEnquiry } from "../endpoints/sales-enquiries_POST.schema";
import type {
  ProductCatalogResponse,
} from "../helpers/commercialTypes";

type MediaSlide = {
  id: number | string;
  imageUrl: string;
  mediaType: "image" | "video";
  caption?: string | null;
  altText: string;
  targetUrl?: string | null;
};

type HomepageContent = {
  headline?: string;
  intro?: string;
  heroImage?: string;
  phone?: string;
  email?: string;
  address?: string;
  announcement?: string;
  news?: string;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type Props = {
  homepage: HomepageContent;
  gallery: MediaSlide[];
  catalog?: ProductCatalogResponse;
  catalogLoading?: boolean;
  catalogError?: string;
  homepageError?: string;
};

type EnquirySelection = {
  interestType: "product" | "service" | "project" | "general";
  interestLabel: string;
  productId?: string;
  categoryId?: string;
  serviceId?: string;
};

type EnquiryForm = {
  contactName: string;
  phone: string;
  email: string;
  organization: string;
  requirements: string;
  preferredContactMethod: "phone" | "email" | "whatsapp";
  website: string;
};

const categoryIcons: Record<string, LucideIcon> = {
  "inverters-backup-power": BatteryCharging,
  "cctv-security-systems": Camera,
  "computers-laptops": Laptop,
  "networking-connectivity": Network,
  "accessories-technology-gadgets": MonitorCog,
  "smart-home-business-technology": ShieldCheck,
};
const serviceIcons: Record<string, LucideIcon> = {
  battery: BatteryCharging,
  camera: Camera,
  laptop: Laptop,
  network: Network,
  consultancy: MonitorCog,
  wrench: Wrench,
};

export default function PublicLanding({
  homepage,
  gallery,
  catalog,
  catalogLoading = false,
  catalogError,
  homepageError,
}: Props) {
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const [ios, setIos] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [activeCategory, setActiveCategory] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [enquirySelection, setEnquirySelection] = useState<EnquirySelection | null>(null);
  const [enquiryForm, setEnquiryForm] = useState<EnquiryForm>({
    contactName: "",
    phone: "",
    email: "",
    organization: "",
    requirements: "",
    preferredContactMethod: "phone",
    website: "",
  });
  const [enquiryError, setEnquiryError] = useState("");
  const [enquiryReference, setEnquiryReference] = useState("");

  const slides = useMemo(() => {
    const uploaded = gallery
      .filter((item) => item.imageUrl && item.altText)
      .slice(0, 3);
    const fallback: MediaSlide[] = [
      ...(homepage.heroImage
        ? [
            {
              id: "company-hero",
              imageUrl: String(homepage.heroImage),
              mediaType: "image" as const,
              caption: "Technology for homes and businesses",
              altText: "Soft Information Technology featured company image",
            },
          ]
        : []),
      {
        id: "stock-security",
        imageUrl:
          "https://images.unsplash.com/photo-1746570059140-bf6427d695c4?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1800",
        mediaType: "image",
        caption: "Security and surveillance",
        altText: "Security camera and surveillance equipment",
      },
      {
        id: "stock-computing",
        imageUrl:
          "https://images.unsplash.com/photo-1768483538267-fce52de424d5?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1800",
        mediaType: "image",
        caption: "Computer and business technology",
        altText: "Laptop and modern computer workspace",
      },
      {
        id: "stock-power",
        imageUrl:
          "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&fm=jpg&q=80&w=1800",
        mediaType: "image",
        caption: "Reliable energy and backup power",
        altText: "Solar panels representing backup power solutions",
      },
    ];
    const merged = [...uploaded];
    for (const item of fallback) {
      if (merged.length >= 3) break;
      if (!merged.some((existing) => existing.id === item.id)) merged.push(item);
    }
    return merged.length ? merged : fallback;
  }, [gallery, homepage.heroImage]);

  const phone = String(homepage.phone || "+2348134947144").replace(/\D/g, "");
  const paused = hovered || focused;
  const whatsapp = `https://wa.me/${phone}`;
  const slide = slides[active] ?? slides[0];
  const targetUrl = isSafeExternalUrl(slide.targetUrl) ? slide.targetUrl : null;
  const headline = String(
    homepage.headline || "Technology solutions|for homes & businesses",
  )
    .split("|")
    .filter(Boolean);
  const newsItems = String(homepage.news || "")
    .replace(/\r?\n/g, "|")
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
  const whatsappLink = (message: string) =>
    `${whatsapp}?text=${encodeURIComponent(`Hello Soft Information Technology Ltd. ${message}`)}`;
  const categories = catalog?.categories ?? [];
  const productList = catalog?.products ?? [];
  const visibleProducts = useMemo(() => {
    const search = productSearch.trim().toLowerCase();
    return productList.filter((product) => {
      const matchesCategory = !activeCategory || product.categoryId === activeCategory;
      const searchable = [
        product.name,
        product.description,
        product.categoryName,
        ...Object.entries(product.specifications).flat(),
      ].join(" ").toLowerCase();
      return matchesCategory && (!search || searchable.includes(search));
    });
  }, [activeCategory, productList, productSearch]);

  const openEnquiry = (selection: EnquirySelection) => {
    setEnquirySelection(selection);
    setEnquiryError("");
    setEnquiryReference("");
  };

  const submitEnquiry = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!enquirySelection) return;
    setEnquiryError("");
    try {
      const result = await postSalesEnquiry({
        ...enquiryForm,
        ...enquirySelection,
        organization: enquiryForm.organization || undefined,
      });
      setEnquiryReference(result.reference);
    } catch (error) {
      setEnquiryError(error instanceof Error ? error.message : "Unable to submit your enquiry.");
    }
  };

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
      if (!sessionStorage.getItem("sit-install-dismissed")) {
        setShowInstall(true);
      }
    };
    const onInstalled = () => {
      setShowInstall(false);
      setInstallPrompt(null);
    };
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setIos(isIOS);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    if (isIOS && !standalone && !sessionStorage.getItem("sit-install-dismissed")) {
      const timer = window.setTimeout(() => setShowInstall(true), 1200);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("appinstalled", onInstalled);
      };
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    setActive((current) => Math.min(current, slides.length - 1));
  }, [slides.length]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReduceMotion(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (slides.length < 2 || paused || reduceMotion) return;
    const timer = window.setInterval(
      () => setActive((current) => (current + 1) % slides.length),
      6500,
    );
    return () => window.clearInterval(timer);
  }, [slides.length, paused, reduceMotion]);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  useEffect(() => {
    if (!enquirySelection) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEnquirySelection(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [enquirySelection]);

  const dismissInstall = () => {
    setShowInstall(false);
    sessionStorage.setItem("sit-install-dismissed", "1");
  };

  const install = async () => {
    if (!installPrompt) {
      setInstallHelp(true);
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setShowInstall(false);
    } catch (error) {
      console.error("App installation prompt failed", error);
      setInstallHelp(true);
    } finally {
      setInstallPrompt(null);
    }
  };

  const closeMenu = () => setMenuOpen(false);

  return (
    <main className={styles.page}>
      <a className={styles.skipLink} href="#main-content">Skip to main content</a>
      <div className={styles.announcement}>
        <span>
          <Zap size={14} aria-hidden="true" />
          POWER · SECURITY · COMPUTING · SUPPORT
        </span>
        <a
          href={whatsappLink("I have a product or service enquiry.")}
          target="_blank"
          rel="noreferrer"
        >
          Talk to our team <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>

      <header className={styles.header}>
        <Link to="/" className={styles.brand} aria-label="Soft Infotech home">
          <img
            src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png"
            alt=""
          />
          <span>
            <b>SOFT INFORMATION</b>
            <small>TECHNOLOGY LTD</small>
          </span>
        </Link>
        <button
          type="button"
          className={styles.menuToggle}
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          aria-controls="public-navigation"
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <nav
          id="public-navigation"
          className={menuOpen ? styles.navOpen : styles.nav}
          aria-label="Main navigation"
        >
          <a href="#products" onClick={closeMenu}>Products</a>
          <a href="#services" onClick={closeMenu}>Services</a>
          <a href="#why-us" onClick={closeMenu}>Why choose us</a>
          <a href="#contact" onClick={closeMenu}>Contact</a>
          <div className={styles.mobileNavActions}>
            <Link to="/login" onClick={closeMenu}>
              Customer / Staff portal <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                openEnquiry({ interestType: "general", interestLabel: "General product or service enquiry" });
              }}
            >
              <MessageCircle size={15} aria-hidden="true" /> Request a quote
            </button>
          </div>
        </nav>
        <div className={styles.headerActions}>
          <Link to="/login" className={styles.portal}>
            Customer / Staff portal <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className={styles.headerWhatsApp}
            onClick={() => openEnquiry({ interestType: "general", interestLabel: "General product or service enquiry" })}
          >
            <MessageCircle size={15} aria-hidden="true" /> Request a quote
          </button>
        </div>
      </header>

      <section className={styles.hero} id="main-content" aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <div className={styles.eyebrow}>
            <i aria-hidden="true" /> TECHNOLOGY FOR HOMES & BUSINESSES
          </div>
          <h1 id="hero-title">
            {headline.map((part, index) => (
              <React.Fragment key={`${part}-${index}`}>
                {index > 0 && <br />}
                <span className={index === 1 ? styles.accent : undefined}>
                  {part}
                </span>
              </React.Fragment>
            ))}
          </h1>
          <p className={styles.heroDescription}>
            {homepage.intro ||
              "Inverters, CCTV, computers and gadgets—backed by expert installation, repairs, servicing and technology consulting."}
          </p>
          <div className={styles.heroActions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => openEnquiry({ interestType: "general", interestLabel: "General product or service enquiry" })}
            >
              <MessageCircle size={17} aria-hidden="true" /> Request a quotation
            </button>
            <a href="#products" className={styles.secondary}>
              Explore products <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
          <div className={styles.heroProof} aria-label="What we do">
            <span><CheckCircle2 aria-hidden="true" /> Sales & supply</span>
            <span><CheckCircle2 aria-hidden="true" /> Repairs & servicing</span>
            <span><CheckCircle2 aria-hidden="true" /> Technical consulting</span>
          </div>
        </div>

        <div
          className={styles.heroVisual}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setFocused(false);
            }
          }}
        >
          <div
            className={styles.mediaFrame}
          >
            {slide.mediaType === "video" ? (
              <video
                key={slide.id}
                src={slide.imageUrl}
                autoPlay={!reduceMotion}
                muted
                loop
                playsInline
                controls={reduceMotion}
                aria-label={slide.altText}
              />
            ) : (
              <img
                key={slide.id}
                src={slide.imageUrl}
                alt={slide.altText}
              />
            )}
            <div className={styles.mediaShade} />
            <div className={styles.mediaTag}><span /> FEATURED SOLUTIONS</div>
            <div className={styles.mediaCaption} aria-live={paused ? "polite" : "off"}>
              <small>SOFT INFORMATION TECHNOLOGY LTD</small>
              <b>{slide.caption || slide.altText}</b>
              {targetUrl && (
                <a href={targetUrl} target="_blank" rel="noopener noreferrer">
                  Learn more <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              )}
            </div>
            {slides.length > 1 && (
              <>
                <div className={styles.slideControls}>
                  <button
                    type="button"
                    onClick={() =>
                      setActive((active - 1 + slides.length) % slides.length)
                    }
                    aria-label="Previous featured image"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActive((active + 1) % slides.length)}
                    aria-label="Next featured image"
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                </div>
                <div className={styles.dots} aria-label="Choose featured image">
                  {slides.map((item, index) => (
                    <button
                      type="button"
                      key={item.id}
                      aria-label={`Show featured image ${index + 1}`}
                      aria-current={index === active ? "true" : undefined}
                      className={index === active ? styles.dotActive : undefined}
                      onClick={() => setActive(index)}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
          {slides.length > 1 && (
            <div className={styles.heroGallery} aria-label="Featured solutions">
              {slides.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  className={index === active ? styles.heroGalleryActive : undefined}
                  onClick={() => setActive(index)}
                  aria-label={`View ${item.caption || item.altText}`}
                  aria-pressed={index === active}
                >
                  {item.mediaType === "video" ? (
                    <video src={item.imageUrl} muted playsInline preload="metadata" />
                  ) : (
                    <img src={item.imageUrl} alt="" loading="lazy" />
                  )}
                  <span>{item.caption || item.altText}</span>
                </button>
              ))}
            </div>
          )}
          <div className={styles.floatCard}>
            <span><ShieldCheck aria-hidden="true" /></span>
            <div>
              <b>One accountable team</b>
              <small>Supply · Installation · Support</small>
            </div>
          </div>
        </div>
      </section>

      {showInstall && (
        <aside className={styles.installBanner}>
          <div>
            <b>Add Soft Infotech to your home screen</b>
            <span>Quick access to your service portal and updates.</span>
          </div>
          <button type="button" onClick={install}>
            {installPrompt ? "Install app" : ios ? "How to add" : "Install / Add"}
          </button>
          <button
            type="button"
            className={styles.dismiss}
            onClick={dismissInstall}
            aria-label="Dismiss install prompt"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </aside>
      )}
      {installHelp && (
        <div className={styles.installModal}>
          <div role="dialog" aria-modal="true" aria-labelledby="install-title">
            <button
              type="button"
              onClick={() => setInstallHelp(false)}
              aria-label="Close install instructions"
            >
              <X aria-hidden="true" />
            </button>
            <h2 id="install-title">Add to Home Screen</h2>
            {ios ? (
              <p>
                On iPhone or iPad, open this page in Safari, tap the Share icon,
                then select <b>Add to Home Screen</b>.
              </p>
            ) : (
              <p>
                Open your browser menu and choose <b>Install app</b> or{" "}
                <b>Add to Home Screen</b>. Supported browsers may also show an
                install icon in the address bar.
              </p>
            )}
          </div>
        </div>
      )}

      {homepage.announcement && (
        <div className={styles.update}>
          <b>COMPANY UPDATE</b><span>{homepage.announcement}</span>
        </div>
      )}
      {homepageError && <p className={styles.catalogError} role="status">Some homepage content could not be loaded. Please refresh or contact our team.</p>}
      {newsItems.length > 0 && (
        <div className={styles.newsStrip} aria-label="Company updates">
          <b>FROM OUR TEAM</b>
          <div>{newsItems.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}</div>
        </div>
      )}

      <section className={styles.products} id="products" aria-labelledby="products-title">
        <div className={styles.sectionHead}>
          <div>
            <span className={styles.kicker}>PRODUCTS & EQUIPMENT</span>
            <h2 id="products-title">Explore technology for your space.</h2>
          </div>
          <p>
            Browse the product categories we supply. Product details and prices
            appear only when confirmed by our team.
          </p>
        </div>
        <div className={styles.productGrid}>
          {categories.map((item) => {
            const Icon = categoryIcons[item.slug] || MonitorCog;
            return (
              <article key={item.id} className={styles.productCard}>
                <div className={styles.productImageFrame}>
                  {item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" /> : <div className={styles.imagePlaceholder}><Icon size={34} aria-hidden="true" /></div>}
                  <span>PRODUCT CATEGORY</span>
                </div>
                <div className={styles.productIcon}><Icon size={25} aria-hidden="true" /></div>
                <h3>{item.name}</h3>
                <p>{item.description || "Speak with our team about equipment options for your needs."}</p>
                <div className={styles.categoryActions}>
                  <button
                    type="button"
                    className={styles.categoryBrowse}
                    onClick={() => {
                      setActiveCategory(item.id);
                      if (productList.length) document.getElementById("featured-products")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
                      else openEnquiry({ interestType: "product", categoryId: item.id, interestLabel: item.name });
                    }}
                  >
                    Shop category <ArrowRight size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={styles.categoryAction}
                    onClick={() => openEnquiry({ interestType: "product", categoryId: item.id, interestLabel: item.name })}
                  >
                    Request a quote
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {catalogLoading && <p className={styles.catalogStatus}>Loading product categories…</p>}
        {catalogError && <p className={styles.catalogError} role="alert">The product catalogue is temporarily unavailable. Please contact us by WhatsApp or try again shortly.</p>}
        {!catalogLoading && !catalogError && categories.length === 0 && <p className={styles.catalogStatus}>Product categories are being configured. Contact us to discuss your requirements.</p>}
        {categories.length > 0 && (
          <div className={styles.featuredCatalog} id="featured-products">
            <div className={styles.catalogHeading}>
              <div><span className={styles.kicker}>FEATURED PRODUCTS</span><h3>Products available for enquiry</h3></div>
              <div className={styles.catalogFilters}>
                <label>Search products<input type="search" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Name, description or specification" /></label>
                <label>Category<select value={activeCategory} onChange={(event) => setActiveCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              </div>
            </div>
            <div className={styles.productGrid}>
              {visibleProducts.map((item) => (
                <article key={item.id} className={styles.productCard}>
                  <div className={styles.productImageFrame}>
                    {item.imageUrl ? <img src={item.imageUrl} alt={item.imageAlt || item.name} loading="lazy" /> : <div className={styles.imagePlaceholder}><MonitorCog size={34} aria-hidden="true" /></div>}
                    <span>{item.availability.replaceAll("_", " ").toUpperCase()}</span>
                  </div>
                  <small>{item.categoryName}</small>
                  <h3>{item.name}</h3>
                  <p>{item.description}</p>
                  {item.price !== null && <b className={styles.productPrice}>{item.currency} {Number(item.price).toLocaleString("en-NG")}</b>}
                  <span className={styles.availability}>{item.availability === "in_stock" && item.stockQuantity !== null ? `${item.stockQuantity} in stock` : item.availability.replaceAll("_", " ")}</span>
                  <details className={styles.productDetails}>
                    <summary>Specifications & details</summary>
                    {Object.keys(item.specifications).length > 0 ? <dl>{Object.entries(item.specifications).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : <p>No specifications have been provided yet.</p>}
                  </details>
                  <button type="button" className={styles.categoryAction} onClick={() => openEnquiry({ interestType: "product", productId: item.id, categoryId: item.categoryId, interestLabel: item.name })}>Request a quote <ArrowRight size={15} aria-hidden="true" /></button>
                  <a className={styles.whatsappProduct} href={whatsappLink(`I am interested in ${item.name}.`)} target="_blank" rel="noreferrer"><MessageCircle size={14} aria-hidden="true" /> Ask on WhatsApp</a>
                </article>
              ))}
            </div>
            {productList.length === 0 && <p className={styles.catalogStatus}>Product details are being added. Request a quote to discuss availability with our team.</p>}
            {productList.length > 0 && visibleProducts.length === 0 && <p className={styles.catalogStatus}>No published products match that search. Try another category or contact our team.</p>}
          </div>
        )}
      </section>

      <section className={styles.services} id="services" aria-labelledby="services-title">
        <div className={styles.sectionHead}>
          <div>
            <span className={styles.kicker}>EXPERT HELP, BEYOND THE SALE</span>
            <h2 id="services-title">From first setup to ongoing care.</h2>
          </div>
          <p>
            Get practical support at every stage—from choosing equipment to
            keeping it working.
          </p>
        </div>
        <div className={styles.serviceGrid}>
          {(catalog?.services ?? []).map((service, index) => {
            const Icon = serviceIcons[service.iconKey] || Wrench;
            return <article className={styles.serviceCard} key={service.id}>
              <div className={styles.serviceTop}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <Icon aria-hidden="true" />
              </div>
              <h3>{service.name}</h3>
              <p>{service.description}</p>
              <button type="button" onClick={() => openEnquiry({ interestType: "service", serviceId: service.id, interestLabel: service.name })}>
                Request service quote <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </article>
          })}
        </div>
        {!catalogLoading && !catalogError && (catalog?.services.length ?? 0) === 0 && <p className={styles.catalogStatus}>Our service catalogue is being updated. For urgent support, use the customer portal.</p>}
      </section>

      <section className={styles.why} id="why-us" aria-labelledby="why-title">
        <div className={styles.whyIntro}>
          <span className={styles.kicker}>WHY WORK WITH US</span>
          <h2 id="why-title">Good technology starts with the right advice.</h2>
          <p>
            We focus on solutions that fit your needs, are set up properly and
            have support when you need it.
          </p>
        </div>
        <div className={styles.whyGrid}>
          <article>
            <b>01 / Understand</b>
            <h3>Start with your needs</h3>
            <p>We listen first, then help scope the right product or service.</p>
          </article>
          <article>
            <b>02 / Deliver</b>
            <h3>Set it up properly</h3>
            <p>Supply, installation and setup are coordinated around your project.</p>
          </article>
          <article>
            <b>03 / Support</b>
            <h3>Stay accountable</h3>
            <p>Reach our team for follow-up, repairs, maintenance and service.</p>
          </article>
        </div>
      </section>

      <section className={styles.cta} id="contact" aria-labelledby="contact-title">
        <div>
          <span>LET’S GET YOUR NEXT PROJECT MOVING</span>
          <h2 id="contact-title">What can we help you power, protect or connect?</h2>
          <p>
            Ask about product availability, quotations, installation, repairs or
            technical consulting.
          </p>
        </div>
        <div>
          <button type="button" onClick={() => openEnquiry({ interestType: "general", interestLabel: "General product or service enquiry" })}>
            <MessageCircle size={17} aria-hidden="true" /> Request a quote
          </button>
          <a href={whatsappLink("I would like to discuss an installation or maintenance service.")} target="_blank" rel="noreferrer">
            <Wrench size={16} aria-hidden="true" /> Book a service on WhatsApp
          </a>
          <Link to="/login">
            Existing customer support <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {enquirySelection && (
        <div className={styles.enquiryOverlay} onMouseDown={(event) => {
          if (event.target === event.currentTarget) setEnquirySelection(null);
        }}>
          <section className={styles.enquiryDialog} role="dialog" aria-modal="true" aria-labelledby="enquiry-title">
            <button type="button" className={styles.enquiryClose} onClick={() => setEnquirySelection(null)} aria-label="Close enquiry form"><X aria-hidden="true" /></button>
            {enquiryReference ? (
              <div className={styles.enquirySuccess} role="status">
                <CheckCircle2 size={38} aria-hidden="true" />
                <h2 id="enquiry-title">Enquiry received</h2>
                <p>Thank you. Our team will follow up using your preferred contact method.</p>
                <b>Reference: {enquiryReference}</b>
                <button type="button" onClick={() => setEnquirySelection(null)}>Close</button>
              </div>
            ) : (
              <>
                <span className={styles.kicker}>TALK TO OUR SOLUTIONS TEAM</span>
                <h2 id="enquiry-title">Request a quote</h2>
                <p className={styles.enquiryContext}>Enquiry for: <b>{enquirySelection.interestLabel}</b></p>
                <form className={styles.enquiryForm} onSubmit={submitEnquiry}>
                  <label>Your name<input required minLength={2} maxLength={160} autoComplete="name" value={enquiryForm.contactName} onChange={(event) => setEnquiryForm({ ...enquiryForm, contactName: event.target.value })} /></label>
                  <label>Phone number<input required type="tel" minLength={7} maxLength={40} autoComplete="tel" value={enquiryForm.phone} onChange={(event) => setEnquiryForm({ ...enquiryForm, phone: event.target.value })} /></label>
                  <label>Email address<input required type="email" maxLength={200} autoComplete="email" value={enquiryForm.email} onChange={(event) => setEnquiryForm({ ...enquiryForm, email: event.target.value })} /></label>
                  <label>Organisation (optional)<input maxLength={160} autoComplete="organization" value={enquiryForm.organization} onChange={(event) => setEnquiryForm({ ...enquiryForm, organization: event.target.value })} /></label>
                  <label className={styles.enquiryFull}>What do you need?<textarea required minLength={15} maxLength={3000} rows={4} placeholder="Share your project requirements, location and preferred timing." value={enquiryForm.requirements} onChange={(event) => setEnquiryForm({ ...enquiryForm, requirements: event.target.value })} /></label>
                  <label>Preferred contact method<select value={enquiryForm.preferredContactMethod} onChange={(event) => setEnquiryForm({ ...enquiryForm, preferredContactMethod: event.target.value as EnquiryForm["preferredContactMethod"] })}><option value="phone">Phone</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select></label>
                  <label className={styles.honeypot} aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={enquiryForm.website} onChange={(event) => setEnquiryForm({ ...enquiryForm, website: event.target.value })} /></label>
                  {enquiryError && <p className={styles.catalogError} role="alert">{enquiryError}</p>}
                  <button type="submit" className={styles.primary}>Send enquiry <ArrowRight size={16} aria-hidden="true" /></button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      <footer className={styles.footer}>
        <div className={styles.footerBrand}>
          <img
            src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png"
            alt="Soft Information Technology Ltd"
          />
          <p>
            Inverters, CCTV, computers and gadgets—with sales, installation,
            repairs, servicing and technology consulting.
          </p>
        </div>
        <div>
          <b>Explore</b>
          <a href="#products">Products</a>
          <a href="#services">Services</a>
          <a href="#why-us">Why choose us</a>
        </div>
        <div>
          <b>Contact</b>
          <span>{homepage.phone || "+234 813 494 7144"}</span>
          <span>{homepage.email || "softinfotech22@gmail.com"}</span>
          <span>{homepage.address || "Nigeria"}</span>
          <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp enquiries</a>
        </div>
        <small>
          © {new Date().getFullYear()} Soft Information Technology Ltd. All rights reserved.
        </small>
      </footer>
    </main>
  );
}
