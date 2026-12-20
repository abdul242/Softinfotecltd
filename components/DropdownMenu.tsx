"use client";

import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import styles from "./DropdownMenu.module.css";

const DropdownMenu = DropdownMenuPrimitive.Root;

   10	// Inside the Floot design canvas a frame provides a portal container, so a
   11	// portal opens inside the frame it was triggered from; everywhere else this
   12	// is undefined and the portal goes to document.body as usual.
   13	const flootPortalContainerContext = (
   14	  globalThis as { __flootPortalContainerContext?: React.Context<HTMLElement | null> }
   15	).__flootPortalContainerContext;
   16	function useFlootPortalContainer(): HTMLElement | undefined {
   17	  // The context is a module constant, so the hook call is unconditional in
   18	  // practice: either always called or never.
   19	  const container = flootPortalContainerContext
   20	    ? React.useContext(flootPortalContainerContext)
   21	    : null;
   22	  return container ?? undefined;
   23	}
   24	
   25	const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger
   26	
   27	const DropdownMenuGroup = DropdownMenuPrimitive.Group;
   28	
   29	const DropdownMenuPortal = DropdownMenuPrimitive.Portal;
   30	
   31	const DropdownMenuSub = DropdownMenuPrimitive.Sub;
   32	
   33	const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;
   34	
   35	const DropdownMenuSubTrigger = React.forwardRef<
   36	  React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>,
   37	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & {
   38	    inset?: boolean;
   39	  }
   40	>(({ className, inset, children, ...props }, ref) => (
   41	  <DropdownMenuPrimitive.SubTrigger
   42	    ref={ref}
   43	    className={`${styles.subTrigger} ${inset ? styles.inset : ""} ${className || ""}`}
   44	    {...props}
   45	  >
   46	    {children}
   47	    <ChevronRight className={styles.subTriggerIcon} />
   48	  </DropdownMenuPrimitive.SubTrigger>
   49	));
   50	DropdownMenuSubTrigger.displayName = "DropdownMenuSubTrigger";
   51	
   52	const DropdownMenuSubContent = React.forwardRef<
   53	  React.ElementRef<typeof DropdownMenuPrimitive.SubContent>,
   54	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
   55	>(({ className, ...props }, ref) => (
   56	  <DropdownMenuPrimitive.SubContent
   57	    ref={ref}
   58	    className={`${styles.subContent} ${className || ""}`}
   59	    {...props}
   60	  />
   61	));
   62	DropdownMenuSubContent.displayName = "DropdownMenuSubContent";
   63	
   64	const DropdownMenuContent = React.forwardRef<
   65	  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
   66	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
   67	>(({ className, sideOffset = 4, ...props }, ref) => (
   68	  <DropdownMenuPrimitive.Portal container={useFlootPortalContainer()}>
   69	    <DropdownMenuPrimitive.Content
   70	      ref={ref}
   71	      sideOffset={sideOffset}
   72	      className={`${styles.content} ${className || ""}`}
   73	      {...props}
   74	    />
   75	  </DropdownMenuPrimitive.Portal>
   76	));
   77	DropdownMenuContent.displayName = "DropdownMenuContent";
   78	
   79	const DropdownMenuItem = React.forwardRef<
   80	  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
   81	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
   82	    inset?: boolean;
   83	  }
   84	>(({ className, inset, ...props }, ref) => (
   85	  <DropdownMenuPrimitive.Item
   86	    ref={ref}
   87	    className={`${styles.item} ${inset ? styles.inset : ""} ${className || ""}`}
   88	    {...props}
   89	  />
   90	));
   91	DropdownMenuItem.displayName = "DropdownMenuItem";
   92	
   93	const DropdownMenuCheckboxItem = React.forwardRef<
   94	  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
   95	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
   96	>(({ className, children, checked, ...props }, ref) => (
   97	  <DropdownMenuPrimitive.CheckboxItem
   98	    ref={ref}
   99	    className={`${styles.checkboxItem} ${className || ""}`}
  100	    checked={checked}
  101	    {...props}
  102	  >
  103	    <span className={styles.checkboxIndicator}>
  104	      <DropdownMenuPrimitive.ItemIndicator>
  105	        <Check />
  106	      </DropdownMenuPrimitive.ItemIndicator>
  107	    </span>
  108	    {children}
  109	  </DropdownMenuPrimitive.CheckboxItem>
  110	));
  111	DropdownMenuCheckboxItem.displayName = "DropdownMenuCheckboxItem";
  112	
  113	const DropdownMenuRadioItem = React.forwardRef<
  114	  React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>,
  115	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
  116	>(({ className, children, ...props }, ref) => (
  117	  <DropdownMenuPrimitive.RadioItem
  118	    ref={ref}
  119	    className={`${styles.radioItem} ${className || ""}`}
  120	    {...props}
  121	  >
  122	    <span className={styles.radioIndicator}>
  123	      <DropdownMenuPrimitive.ItemIndicator>
  124	        <div className={styles.radioIndicatorCircle} />
  125	      </DropdownMenuPrimitive.ItemIndicator>
  126	    </span>
  127	    {children}
  128	  </DropdownMenuPrimitive.RadioItem>
  129	));
  130	DropdownMenuRadioItem.displayName = "DropdownMenuRadioItem";
  131	
  132	const DropdownMenuLabel = React.forwardRef<
  133	  React.ElementRef<typeof DropdownMenuPrimitive.Label>,
  134	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & {
  135	    inset?: boolean;
  136	  }
  137	>(({ className, inset, ...props }, ref) => (
  138	  <DropdownMenuPrimitive.Label
  139	    ref={ref}
  140	    className={`${styles.label} ${inset ? styles.inset : ""} ${className || ""}`}
  141	    {...props}
  142	  />
  143	));
  144	DropdownMenuLabel.displayName = "DropdownMenuLabel";
  145	
  146	const DropdownMenuSeparator = React.forwardRef<
  147	  React.ElementRef<typeof DropdownMenuPrimitive.Separator>,
  148	  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
  149	>(({ className, ...props }, ref) => (
  150	  <DropdownMenuPrimitive.Separator
  151	    ref={ref}
  152	    className={`${styles.separator} ${className || ""}`}
  153	    {...props}
  154	  />
  155	));
  156	DropdownMenuSeparator.displayName = "DropdownMenuSeparator";
  157	
  158	const DropdownMenuShortcut = ({
  159	  className,
  160	  ...props
  161	}: React.HTMLAttributes<HTMLSpanElement>) => {
  162	  return (
  163	    <span className={`${styles.shortcut} ${className || ""}`} {...props} />
  164	  );
  165	};
  166	DropdownMenuShortcut.displayName = "DropdownMenuShortcut";
  167	
  168	export {
  169	  DropdownMenu,
  170	  DropdownMenuTrigger,
  171	  DropdownMenuContent,
  172	  DropdownMenuItem,
  173	  DropdownMenuCheckboxItem,
  174	  DropdownMenuRadioItem,
  175	  DropdownMenuLabel,
  176	  DropdownMenuSeparator,
  177	  DropdownMenuShortcut,
  178	  DropdownMenuGroup,
  179	  DropdownMenuPortal,
  180	  DropdownMenuSub,
  181	  DropdownMenuSubContent,
  182	  DropdownMenuSubTrigger,
  183	  DropdownMenuRadioGroup,
  184	};
  185	

