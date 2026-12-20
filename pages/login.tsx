import React from "react";
import { Link, Navigate } from "react-router-dom";
import { ShieldCheck, Wrench, ArrowLeft } from "lucide-react";
import { PasswordLoginForm } from "../components/PasswordLoginForm";
import { useAuth } from "../helpers/useAuth";
import styles from "./login.module.css";

export default function LoginPage() {
  const { authState } = useAuth();
   10	  if (authState.type === "authenticated") return <Navigate to="/" replace />;
   11	  return <main className={styles.page}>
   12	    <div className={styles.brand}><img src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png" alt="Soft Information Technology Ltd logo" style={{width:150,height:64,objectFit:"contain",background:"#fff",borderRadius:6}}/><div><b>SOFT INFORMATION TECHNOLOGY LTD</b><span>ENTERPRISE MANAGEMENT SYSTEM</span></div></div>
   13	    <div className={styles.panel}>
   14	      <div className={styles.eyebrow}><ShieldCheck size={15}/> SECURE WORKSPACE</div>
   15	      <h1>Welcome back.</h1>
   16	      <p className={styles.sub}>Sign in to manage service operations and customer requests.</p>
   17	      <PasswordLoginForm />
   18	      <div className={styles.switch}>Need portal access? <a href="https://wa.me/2348134947144" target="_blank" rel="noreferrer">Contact Soft Information Technology Ltd</a></div>
   19	      <div className={styles.foot}><Link to="/"><ArrowLeft size={14}/> Back to service desk</Link><span>Protected access · SIT-EMS</span></div>
   20	    </div>
   21	    <p className={styles.bottom}>Reliable service. Accountable delivery. <a href="https://wa.me/2348134947144" target="_blank" rel="noreferrer">Need help? Contact us</a></p>
   22	  </main>;
   23	}

