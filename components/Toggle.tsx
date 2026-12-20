"use client"

import * as React from "react"
import * as TogglePrimitive from "@radix-ui/react-toggle"
import styles from "./Toggle.module.css"

export const Toggle = React.forwardRef<
  React.ElementRef<typeof TogglePrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TogglePrimitive.Root> &
   10	    {
   11	      variant?: "default" | "outline";
   12	      size?: "md" | "sm" | "lg";
   13	      /** "pill" makes the toggle fully rounded. */
   14	      shape?: "default" | "pill";
   15	    }
   16	>(({ className, variant = "default", size = "md", shape = "default", ...props }, ref) => (
   17	  <TogglePrimitive.Root
   18	    ref={ref}
   19	    className={`${styles.toggle} ${styles["toggle-variant-" + variant]} ${styles["toggle-size-" + size]} ${shape === "pill" ? styles["toggle-shape-pill"] : ""} ${className ?? ""}`}
   20	    {...props}
   21	  />
   22	))
   23	
   24	Toggle.displayName = TogglePrimitive.Root.displayName
   25	

