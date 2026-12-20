"use client";

import * as React from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";
import styles from "./Accordion.module.css";

type AccordionProps = React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Root> & {
  /** "card" (default): one bordered container. "plain": dividers only. */
   10	  variant?: "card" | "plain";
   11	};
   12	
   13	const Accordion = React.forwardRef<
   14	  React.ElementRef<typeof AccordionPrimitive.Root>,
   15	  AccordionProps
   16	>(({ className, variant = "card", ...props }, ref) => (
   17	  <AccordionPrimitive.Root
   18	    ref={ref}
   19	    className={`${variant === "plain" ? styles.plain : styles.card} ${className || ""}`}
   20	    {...props}
   21	  />
   22	));
   23	Accordion.displayName = "Accordion";
   24	
   25	const AccordionItem = React.forwardRef<
   26	  React.ElementRef<typeof AccordionPrimitive.Item>,
   27	  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
   28	>(({ className, ...props }, ref) => (
   29	  <AccordionPrimitive.Item
   30	    ref={ref}
   31	    className={`${styles.item} ${className || ""}`}
   32	    {...props}
   33	  />
   34	));
   35	AccordionItem.displayName = "AccordionItem";
   36	
   37	const AccordionTrigger = React.forwardRef<
   38	  React.ElementRef<typeof AccordionPrimitive.Trigger>,
   39	  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
   40	>(({ className, children, ...props }, ref) => (
   41	  <AccordionPrimitive.Header className={styles.header}>
   42	    <AccordionPrimitive.Trigger
   43	      ref={ref}
   44	      className={`${styles.trigger} ${className || ""}`}
   45	      {...props}
   46	    >
   47	      {children}
   48	      <ChevronDown className={styles.icon} />
   49	    </AccordionPrimitive.Trigger>
   50	  </AccordionPrimitive.Header>
   51	));
   52	AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;
   53	
   54	const AccordionContent = React.forwardRef<
   55	  React.ElementRef<typeof AccordionPrimitive.Content>,
   56	  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
   57	>(({ className, children, ...props }, ref) => (
   58	  <AccordionPrimitive.Content
   59	    ref={ref}
   60	    className={`${styles.content} ${className || ""}`}
   61	    {...props}
   62	  >
   63	    <div className={styles.contentInner}>{children}</div>
   64	  </AccordionPrimitive.Content>
   65	));
   66	
   67	AccordionContent.displayName = AccordionPrimitive.Content.displayName;
   68	
   69	export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
   70