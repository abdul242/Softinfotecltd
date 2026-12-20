import React from "react";
import { Slot } from "@radix-ui/react-slot";
import styles from "./Button.module.css";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "primary"
    | "outline"
    | "ghost"
   10	    | "link"
   11	    | "secondary"
   12	    | "destructive";
   13	  size?: "sm" | "md" | "lg" | "icon" | "icon-sm" | "icon-md" | "icon-lg";
   14	  /** "pill" makes the button fully rounded. */
   15	  shape?: "default" | "pill";
   16	  asChild?: boolean;
   17	}
   18	
   19	export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
   20	  (
   21	    {
   22	      children,
   23	      variant = "primary",
   24	      size = "md",
   25	      shape = "default",
   26	      asChild = false,
   27	      className,
   28	      disabled,
   29	      type = "button",
   30	      ...props
   31	    },
   32	    ref,
   33	  ) => {
   34	    const Comp = asChild ? Slot : "button";
   35	
   36	    return (
   37	      <Comp
   38	        ref={ref}
   39	        type={type}
   40	        className={`
   41	        ${styles.button} 
   42	        ${styles[variant]} 
   43	        ${styles[size]} 
   44	        ${shape === "pill" ? styles.pill : ""} 
   45	        ${disabled ? styles.disabled : ""} 
   46	        ${className || ""}
   47	      `}
   48	        disabled={disabled}
   49	        {...props}
   50	      >
   51	        {children}
   52	      </Comp>
   53	    );
   54	  },
   55	);
   56	
   57	Button.displayName = "Button";
   58