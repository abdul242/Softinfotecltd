"use client"

import * as React from "react"
import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group"
import toggleStyles from "./Toggle.module.css"
import styles from "./ToggleGroup.module.css"

// A segmented control: the items sit in a tinted track and the pressed one is
// raised as a card. `variant` is accepted for compatibility; the segmented
   10	// look is the same for both.
   11	//
   12	// Meant for 2-5 short options in one row. The track is an inner element, not
   13	// the root: a className on the group (say `display: flex; flex-wrap: wrap`
   14	// for a filter bar) styles the outer box, which has the track as its only
   15	// child, so it can never split the items onto a second row. When the row does
   16	// not fit, the track scrolls sideways and a focused item scrolls into view.
   17	type VariantProps = {
   18	  variant?: "default" | "outline";
   19	  size?: "sm" | "md" | "lg" | "icon" | "icon-sm" | "icon-md" | "icon-lg";
   20	  /** "pill" makes the track and its items fully rounded. */
   21	  shape?: "default" | "pill";
   22	}
   23	
   24	type ItemSize = "sm" | "md" | "lg"
   25	
   26	const itemSize = (size: VariantProps["size"]): ItemSize =>
   27	  size === "sm" || size === "icon-sm" ? "sm" : size === "lg" || size === "icon-lg" ? "lg" : "md"
   28	
   29	const ToggleGroupContext = React.createContext<VariantProps>({
   30	  size: "md",
   31	  variant: "default",
   32	  shape: "default",
   33	})
   34	
   35	const ToggleGroup = React.forwardRef<
   36	  React.ElementRef<typeof ToggleGroupPrimitive.Root>,
   37	  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root> &
   38	    VariantProps
   39	>(({ className, variant = "default", size = "md", shape = "default", children, ...props }, ref) => (
   40	  <ToggleGroupPrimitive.Root
   41	    ref={ref}
   42	    className={`${styles.toggleGroup} ${shape === "pill" ? styles.pill : ""} ${className ?? ""}`}
   43	    {...props}
   44	  >
   45	    <ToggleGroupContext.Provider value={{ variant, size, shape }}>
   46	      <div className={styles.track}>{children}</div>
   47	    </ToggleGroupContext.Provider>
   48	  </ToggleGroupPrimitive.Root>
   49	))
   50	
   51	ToggleGroup.displayName = ToggleGroupPrimitive.Root.displayName
   52	
   53	const ToggleGroupItem = React.forwardRef<
   54	  React.ElementRef<typeof ToggleGroupPrimitive.Item>,
   55	  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> &
   56	    VariantProps
   57	>(({ className, children, variant: _variant, size, shape: _shape, onFocus, ...props }, ref) => {
   58	  const { size: groupSize } = React.useContext(ToggleGroupContext)
   59	  const s = itemSize(size ?? groupSize)
   60	
   61	  return (
   62	    <ToggleGroupPrimitive.Item
   63	      ref={ref}
   64	      className={`${toggleStyles.toggle} ${toggleStyles["toggle-size-" + s]} ${styles.item} ${styles["item-size-" + s]} ${className ?? ""}`}
   65	      onFocus={(e) => {
   66	        // Keyboard focus can land on an item scrolled out of a narrow track.
   67	        e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })
   68	        onFocus?.(e)
   69	      }}
   70	      {...props}
   71	    >
   72	      {children}
   73	    </ToggleGroupPrimitive.Item>
   74	  )
   75	})
   76	
   77	ToggleGroupItem.displayName = ToggleGroupPrimitive.Item.displayName
   78	
   79	export { ToggleGroup, ToggleGroupItem }
   80	

