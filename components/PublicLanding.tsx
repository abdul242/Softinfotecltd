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
  ClipboardCheck,
  Laptop,
  Menu,
  MessageCircle,
  MonitorCog,
  ShieldCheck,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import styles from "./PublicLanding.module.css";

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

type Props = { homepage: HomepageContent; gallery: MediaSlide[] };

const products: {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  image: string;
  imageAlt: string;
  copy: string;
  message: string;
}[] = [
  {
    icon: BatteryCharging,
    eyebrow: "POWER & ENERGY",
    title: "Inverters & backup power",
    image:
      "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&fm=jpg&q=80&w=1200",
    imageAlt: "Solar panels representing backup power solutions",
    copy: "Inverters, batteries, solar accessories and reliable power systems.",
    message: "I am interested in inverters and backup power solutions.",
  },
  {
    icon: Camera,
    eyebrow: "SECURITY & SURVEILLANCE",
    title: "CCTV & security systems",
    image:
      "https://images.unsplash.com/photo-1746570059140-bf6427d695c4?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1200",
    imageAlt: "Security camera and surveillance equipment",
    copy: "Cameras, recording equipment, access control and security accessories.",
    message: "I am interested in CCTV and security systems.",
  },
  {
    icon: Laptop,
    eyebrow: "COMPUTERS & GADGETS",
    title: "Computers & IT gadgets",
    image:
      "https://images.unsplash.com/photo-1768483538267-fce52de424d5?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1200",
    imageAlt: "Laptop and modern computer workspace",
    copy: "Computers, peripherals and practical technology for work and home.",
    message: "I am interested in computers and IT gadgets.",
  },
];

const services: {
  icon: LucideIcon;
  number: string;
  title: string;
  copy: string;
  message: string;
}[] = [
  {
    icon: Wrench,
    number: "01",
    title: "Repairs & servicing",
    copy: "Troubleshooting and maintenance for inverters, CCTV systems and computers.",
    message: "I need repair or servicing support.",
  },
  {
    icon: ClipboardCheck,
    number: "02",
    title: "Installation & setup",
    copy: "Site assessment, installation, configuration, testing and handover.",
    message: "I would like to discuss installation or setup.",
  },
  {
    icon: MonitorCog,
    number: "03",
    title: "Technology consulting",
    copy: "Practical advice on equipment, system design and technology projects.",
    message: "I would like technology consulting.",
  },
  {
    icon: ShieldCheck,
    number: "04",
    title: "Ongoing support",
    copy: "Responsive technical assistance and planned maintenance for your systems.",
    message: "I would like ongoing technical support.",
  },
];

export default function PublicLanding({ homepage, gallery }: Props) {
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
  const headline = String(
    homepage.headline || "Power your space.|Protect what matters.|Stay connected.",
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

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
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

    if (!standalone && !sessionStorage.getItem("sit-install-dismissed")) {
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
            <a
              href={whatsappLink("I would like to request a quotation.")}
              target="_blank"
              rel="noreferrer"
              onClick={closeMenu}
            >
              <MessageCircle size={15} aria-hidden="true" /> Request a quote
            </a>
          </div>
        </nav>
        <div className={styles.headerActions}>
          <Link to="/login" className={styles.portal}>
            Customer / Staff portal <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <a
            className={styles.headerWhatsApp}
            href={whatsappLink("I would like to request a quotation.")}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={15} aria-hidden="true" /> Get a quote
          </a>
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
            <a
              href={whatsappLink("I would like a quotation for your products or services.")}
              target="_blank"
              rel="noreferrer"
              className={styles.primary}
            >
              <MessageCircle size={17} aria-hidden="true" /> Request a quotation
            </a>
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
              {slide.targetUrl && (
                <a href={slide.targetUrl} target="_blank" rel="noreferrer">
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
            <h2 id="products-title">Technology that works for you.</h2>
          </div>
          <p>
            Tell us what you need. We’ll help you choose the right equipment,
            configuration and support.
          </p>
        </div>
        <div className={styles.productGrid}>
          {products.map((item) => (
            <a
              key={item.title}
              className={styles.productCard}
              href={whatsappLink(item.message)}
              target="_blank"
              rel="noreferrer"
            >
              <div className={styles.productImageFrame}>
                <img src={item.image} alt={item.imageAlt} loading="lazy" />
                <span>ASK ABOUT THIS CATEGORY</span>
              </div>
              <div className={styles.productIcon}>
                <item.icon size={25} aria-hidden="true" />
              </div>
              <small>{item.eyebrow}</small>
              <h3>{item.title}</h3>
              <p>{item.copy}</p>
              <b>Make an enquiry <ArrowUpRight size={15} aria-hidden="true" /></b>
            </a>
          ))}
        </div>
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
          {services.map((service) => (
            <article className={styles.serviceCard} key={service.number}>
              <div className={styles.serviceTop}>
                <span>{service.number}</span>
                <service.icon aria-hidden="true" />
              </div>
              <h3>{service.title}</h3>
              <p>{service.copy}</p>
              <a href={whatsappLink(service.message)} target="_blank" rel="noreferrer">
                Discuss this service <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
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
          <a href={whatsappLink("I would like to make an enquiry.")} target="_blank" rel="noreferrer">
            <MessageCircle size={17} aria-hidden="true" /> Chat with us on WhatsApp
          </a>
          <Link to="/login">
            Customer / Staff portal <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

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
