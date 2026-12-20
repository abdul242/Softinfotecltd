import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, BatteryCharging, Camera, CheckCircle2, ChevronLeft, ChevronRight, Laptop, Menu, MessageCircle, ShieldCheck, Wrench, X, Zap } from "lucide-react";
import styles from "./PublicLanding.module.css";

type MediaSlide = { id: number | string; imageUrl: string; mediaType: "image" | "video"; caption?: string | null; altText: string; targetUrl?: string | null };
type Props = { homepage: any; gallery: MediaSlide[] };

export default function PublicLanding({ homepage, gallery }: Props) {
   10	  const [active, setActive] = useState(0);
   11	  const [paused, setPaused] = useState(false);
   12	  const [installPrompt, setInstallPrompt] = useState<any>(null);
   13	  const [showInstall, setShowInstall] = useState(false);
   14	  const [installHelp, setInstallHelp] = useState(false);
   15	  const [ios, setIos] = useState(false);
   16	  const [menuOpen, setMenuOpen] = useState(false);
   17	  const slides = useMemo(() => {
   18	    const uploaded = gallery.filter(item => item.imageUrl && item.altText);
   19	    const fallback: MediaSlide[] = [
   20	      ...(homepage.heroImage ? [{ id: "company-hero", imageUrl: String(homepage.heroImage), mediaType: "image" as const, caption: "Technology solutions for homes and businesses", altText: "Soft Information Technology featured company image" }] : []),
   21	      { id: "stock-solar-cctv", imageUrl: "https://images.unsplash.com/photo-1746570059140-bf6427d695c4?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1800", mediaType: "image" as const, caption: "Solar-powered security and surveillance", altText: "Solar panel powering a security camera — Unsplash, Mother Flocker" },
   22	      { id: "stock-business-it", imageUrl: "https://images.unsplash.com/photo-1768483538267-fce52de424d5?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1800", mediaType: "image" as const, caption: "Business computing and IT solutions", altText: "Professional laptop workspace — Unsplash, Gabriel Weyand" },
   23	      { id: "stock-power-backup", imageUrl: "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&fm=jpg&q=80&w=1200", mediaType: "image" as const, caption: "Reliable energy and backup power", altText: "Solar energy panels in a sunny landscape" }
   24	    ];
   25	    const merged = [...uploaded];
   26	    for (const item of fallback) if (merged.length < 3 && !merged.some(existing => existing.id === item.id)) merged.push(item);
   27	    return merged.length ? merged : fallback;
   28	  }, [gallery, homepage.heroImage]);
   29	  const whatsapp = "https://wa.me/" + String(homepage.phone || "+2348134947144").replace(/\D/g, "");
   30	  const products = [
   31	    { icon: BatteryCharging, eyebrow: "POWER & ENERGY", title: "Inverters & backup power", image: "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&fm=jpg&q=80&w=1200", imageAlt: "Solar panels representing inverter and backup power solutions", copy: "Inverters, batteries, solar accessories, installation and maintenance.", message: "I am interested in inverter and backup power solutions." },
   32	    { icon: Camera, eyebrow: "SECURITY & SURVEILLANCE", title: "CCTV & security systems", image: "https://images.unsplash.com/photo-1746570059140-bf6427d695c4?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1200", imageAlt: "Security camera and solar-powered surveillance equipment", copy: "Cameras, recording equipment, access control and professional installation.", message: "I am interested in CCTV and security systems." },
   33	    { icon: Laptop, eyebrow: "COMPUTING & DEVICES", title: "Computers & IT gadgets", image: "https://images.unsplash.com/photo-1768483538267-fce52de424d5?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=80&w=1200", imageAlt: "Laptop and modern computer workspace", copy: "Laptops, desktops, peripherals, accessories and business technology.", message: "I am interested in computers and IT gadgets." }
   34	  ];
   35	  useEffect(() => {
   36	    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event); };
   37	    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
   38	    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
   39	    setIos(isIOS);
   40	    window.addEventListener("beforeinstallprompt", onPrompt);
   41	    if (!standalone && !sessionStorage.getItem("sit-install-dismissed")) {
   42	      const timer = window.setTimeout(() => setShowInstall(true), 1200);
   43	      return () => { window.clearTimeout(timer); window.removeEventListener("beforeinstallprompt", onPrompt); };
   44	    }
   45	    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
   46	  }, []);
   47	  useEffect(() => {
   48	    if (slides.length < 2 || paused) return;
   49	    const timer = window.setInterval(() => setActive(current => (current + 1) % slides.length), 6500);
   50	    return () => window.clearInterval(timer);
   51	  }, [slides.length, paused]);
   52	  const dismissInstall = () => { setShowInstall(false); sessionStorage.setItem("sit-install-dismissed", "1"); };
   53	  const install = async () => {
   54	    if (installPrompt) {
   55	      await installPrompt.prompt();
   56	      const choice = await installPrompt.userChoice;
   57	      if (choice?.outcome === "accepted") setShowInstall(false);
   58	      setInstallPrompt(null);
   59	    } else {
   60	      setInstallHelp(true);
   61	    }
   62	  };
   63	  const newsItems = String(homepage.news || "").replaceAll(String.fromCharCode(10),"|").split("|").map((item:string) => item.trim()).filter(Boolean);
   64	  const slide = slides[active];
   65	  return <main className={styles.page}>
   66	    <div className={styles.announcement}><span><Zap size={14}/> TECHNOLOGY · SECURITY · POWER · SUPPORT</span><a href={whatsapp + "?text=Hello%20Soft%20Information%20Technology%20Ltd%2C%20I%20have%20an%20enquiry."} target="_blank" rel="noreferrer">Talk to our team <ArrowUpRight size={13}/></a></div>
   67	    <header className={styles.header}>
   68	      <Link to="/" className={styles.brand}><img src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png" alt="Soft Information Technology Ltd"/><span><b>SOFT INFORMATION</b><small>TECHNOLOGY LTD</small></span></Link>
   69	      <button className={styles.menuToggle} onClick={() => setMenuOpen(v => !v)} aria-label="Toggle navigation">{menuOpen ? <X/> : <Menu/>}</button>
   70	      <nav className={menuOpen ? styles.navOpen : ""}><a href="#solutions" onClick={() => setMenuOpen(false)}>Solutions</a><a href="#products" onClick={() => setMenuOpen(false)}>Products</a><a href="#why-us" onClick={() => setMenuOpen(false)}>Why choose us</a><a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a><div className={styles.mobileNavActions}><Link to="/login" onClick={() => setMenuOpen(false)}>Customer / Staff portal <ArrowUpRight size={15}/></Link><a href={whatsapp + "?text=Hello%20Soft%20Information%20Technology%20Ltd"} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}><MessageCircle size={15}/> Get a quote</a></div></nav>
   71	      <div className={styles.headerActions}><Link to="/login" className={styles.portal}>Customer / Staff portal <ArrowUpRight size={15}/></Link><a className={styles.headerWhatsApp} href={whatsapp + "?text=Hello%20Soft%20Information%20Technology%20Ltd"} target="_blank" rel="noreferrer"><MessageCircle size={15}/> Get a quote</a></div>
   72	    </header>
   73	
   74	    <section className={styles.hero}>
   75	      <div className={styles.heroCopy}>
   76	        <div className={styles.eyebrow}><i/> TECHNOLOGY SOLUTIONS FOR HOMES & BUSINESSES</div>
   77	        <h1>{String(homepage.headline || "Power your space.|Secure what matters.|Stay connected.").split("|").map((part:string,index:number)=><React.Fragment key={index}>{index>0&&<br/>}{index===1?<em>{part}</em>:part}</React.Fragment>)}</h1>
   78	        <p>{homepage.intro || "Practical technology products and dependable technical services—from backup power and CCTV to computers, installations and ongoing support."}</p>
   79	        <div className={styles.heroActions}><a href={whatsapp + "?text=Hello%2C%20I%20would%20like%20a%20quotation%20for%20your%20products%20or%20services."} target="_blank" rel="noreferrer" className={styles.primary}><MessageCircle size={17}/> Request a quotation</a><a href="#products" className={styles.secondary}>Explore products <ArrowRight size={16}/></a></div>
   80	        <div className={styles.heroProof}><span><CheckCircle2/> Product supply</span><span><CheckCircle2/> Professional installation</span><span><CheckCircle2/> After-sales support</span></div>
   81	      </div>
   82	      <div className={styles.heroVisual}>
   83	        {slide ? <div className={styles.mediaFrame} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
   84	          {slide.mediaType === "video" ? <video key={slide.id} src={slide.imageUrl} autoPlay muted loop playsInline controls={false} poster={undefined} aria-label={slide.altText}/> : <img key={slide.id} src={slide.imageUrl} alt={slide.altText}/>}
   85	          <div className={styles.mediaShade}/>
   86	          <div className={styles.mediaTag}><span/> FEATURED SOLUTIONS</div>
   87	          <div className={styles.mediaCaption}><small>SOFT INFORMATION TECHNOLOGY LTD</small><b>{slide.caption || slide.altText}</b>{slide.targetUrl && <a href={slide.targetUrl} target="_blank" rel="noreferrer">Learn more <ArrowUpRight size={14}/></a>}</div>
   88	          {slides.length > 1 && <><button className={styles.prev} onClick={() => setActive((active - 1 + slides.length) % slides.length)} aria-label="Previous slide"><ChevronLeft/></button><button className={styles.next} onClick={() => setActive((active + 1) % slides.length)} aria-label="Next slide"><ChevronRight/></button><div className={styles.dots}>{slides.map((item, index) => <button key={item.id} aria-label={"Show slide " + (index + 1)} className={index === active ? styles.dotActive : ""} onClick={() => setActive(index)}/>)}</div></>}
   89	        </div> : <div className={styles.fallbackVisual}><img src={homepage.heroImage || "/_cdn/static/640e8b0f-a5cd-4742-b56e-da30fcf1cd95.png"} alt="Technology solutions"/><div><small>INTEGRATED TECHNOLOGY SOLUTIONS</small><b>One reliable partner for your technology needs.</b></div></div>}
   90	        {slides.length > 1 && <div className={styles.heroGallery} aria-label="More featured technology solutions">{slides.map((item,index) => <button type="button" key={item.id} className={index===active?styles.heroGalleryActive:""} onClick={()=>setActive(index)} aria-label={"View "+(item.caption||item.altText)}>{item.mediaType==="video"?<video src={item.imageUrl} muted playsInline preload="metadata"/>:<img src={item.imageUrl} alt={item.altText}/>}<span>{item.caption||item.altText}</span></button>)}</div>}
   91	        <div className={styles.floatCard}><span><ShieldCheck/></span><div><b>One accountable team</b><small>Supply · Installation · Support</small></div></div>
   92	      </div>
   93	    </section>
   94	
   95	    {showInstall && <aside className={styles.installBanner}><div><b>Add Soft Infotech to your home screen</b><span>Quick access to your service portal and updates.</span></div><button onClick={install}>{installPrompt ? "Install app" : ios ? "How to add" : "Install / Add"}</button><button className={styles.dismiss} onClick={dismissInstall} aria-label="Dismiss install prompt"><X size={17}/></button></aside>}
   96	    {installHelp && <div className={styles.installModal}><div><button onClick={() => setInstallHelp(false)} aria-label="Close"><X/></button><h3>Add to Home Screen</h3>{ios ? <p>On iPhone or iPad, open this page in Safari, tap the Share icon, then select <b>Add to Home Screen</b>.</p> : <p>Open your browser menu and choose <b>Install app</b> or <b>Add to Home Screen</b>. On supported browsers, you may also see an install icon in the address bar.</p>}<small>Some browsers only offer installation after the site meets their installability checks. This website cannot force the browser's native prompt to appear.</small></div></div>}
   97	
   98	    {homepage.announcement && <div className={styles.update}><b>COMPANY UPDATE</b><span>{homepage.announcement}</span></div>}
   99	    {newsItems.length > 0 && <div className={styles.newsStrip}><b>TECHNOLOGY INSIGHTS</b><div>{newsItems.map((item:string,index:number)=><span key={index}>{item}</span>)}</div></div>}
  100	
  101	    <section className={styles.products} id="products"><div className={styles.sectionHead}><div><span className={styles.kicker}>WHAT WE SUPPLY</span><h2>Technology for everyday life and business.</h2></div><p>Tell us what you need. We’ll help you identify a suitable product, configuration or service.</p></div><div className={styles.productGrid}>{products.map(item => <a key={item.title} className={styles.productCard} href={whatsapp + "?text=" + encodeURIComponent("Hello Soft Information Technology Ltd. " + item.message)} target="_blank" rel="noreferrer"><div className={styles.productImageFrame}><img src={item.image} alt={item.imageAlt} loading="lazy"/><span>VIEW CATEGORY</span></div><div className={styles.productIcon}><item.icon size={26}/></div><small>{item.eyebrow}</small><h3>{item.title}</h3><p>{item.copy}</p><b>Enquire about this <ArrowUpRight size={15}/></b></a>)}</div></section>
  102	
  103	    <section className={styles.solutions} id="solutions"><div className={styles.solutionsIntro}><span className={styles.kicker}>FROM PLANNING TO AFTER-SALES</span><h2>More than a product supplier.</h2><p>We help you select, deploy, configure and maintain technology that works in the real world.</p><a href={whatsapp + "?text=Hello%2C%20I%20would%20like%20to%20discuss%20a%20technology%20project."} target="_blank" rel="noreferrer">Discuss your project <ArrowUpRight size={15}/></a></div><div className={styles.solutionList}><article><span>01</span><div><Wrench/><b>Installation & configuration</b><p>Professional setup, testing, commissioning and handover.</p></div></article><article><span>02</span><div><ShieldCheck/><b>Maintenance & technical support</b><p>Diagnostics, repairs, preventive maintenance and service support.</p></div></article><article><span>03</span><div><Laptop/><b>Business IT & infrastructure</b><p>Computers, networking, office technology and project delivery.</p></div></article></div></section>
  104	
  105	    <section className={styles.why} id="why-us"><div><span className={styles.kicker}>WHY WORK WITH US</span><h2>Technology should make life easier—not more complicated.</h2></div><div className={styles.whyGrid}><article><b>01 / Understand</b><h3>Start with your needs</h3><p>We listen first, then help scope the right product or solution.</p></article><article><b>02 / Deliver</b><h3>Configure it properly</h3><p>Supply, installation and setup are coordinated around the agreed scope.</p></article><article><b>03 / Support</b><h3>Stay accountable</h3><p>Reach our team for follow-up, maintenance and service requests.</p></article></div></section>
  106	
  107	    <section className={styles.cta} id="contact"><div><span>LET’S GET YOUR NEXT PROJECT MOVING</span><h2>What can we help you power, protect or connect?</h2><p>Speak with our team about product availability, quotations, installations or technical support.</p></div><div><a href={whatsapp + "?text=Hello%20Soft%20Information%20Technology%20Ltd%2C%20I%20would%20like%20to%20make%20an%20enquiry."} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Chat with us on WhatsApp</a><Link to="/login">Customer / Staff portal <ArrowUpRight size={15}/></Link></div></section>
  108	    <footer className={styles.footer}><div className={styles.footerBrand}><img src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png" alt="Soft Information Technology Ltd"/><p>Reliable technology products, professional deployment and support for homes and businesses.</p></div><div><b>Explore</b><a href="#products">Products</a><a href="#solutions">Services</a><a href="#why-us">Why choose us</a></div><div><b>Contact</b><span>{homepage.phone || "+234 813 494 7144"}</span><span>{homepage.email || "softinfotech22@gmail.com"}</span><span>{homepage.address || "Nigeria"}</span><a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp enquiries</a></div><small>© {new Date().getFullYear()} Soft Information Technology Ltd. All rights reserved.</small></footer>
  109	  </main>;
  110	}
  111	

