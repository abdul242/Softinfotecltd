import React, { useState } from "react";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import {
  Form,
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
   10	  useForm,
   11	} from "./Form";
   12	import { Input } from "./Input";
   13	import { Button } from "./Button";
   14	import { Spinner } from "./Spinner";
   15	import { PasswordResetForm } from "./PasswordResetForm";
   16	import styles from "./PasswordLoginForm.module.css";
   17	import {
   18	  schema,
   19	  postLogin,
   20	} from "../endpoints/auth/login_with_password_POST.schema";
   21	import { useAuth } from "../helpers/useAuth";
   22	import superjson from "superjson";
   23	
   24	export type LoginFormData = z.infer<typeof schema>;
   25	
   26	interface PasswordLoginFormProps {
   27	  className?: string;
   28	}
   29	
   30	export const PasswordLoginForm: React.FC<PasswordLoginFormProps> = ({
   31	  className,
   32	}) => {
   33	  const [isLoading, setIsLoading] = useState(false);
   34	  const [error, setError] = useState<string | null>(null);
   35	  const [notice, setNotice] = useState<string | null>(null);
   36	  const [resetting, setResetting] = useState(false);
   37	  const [mustChangePassword, setMustChangePassword] = useState(false);
   38	  const [newPassword, setNewPassword] = useState("");
   39	  const [passwordError, setPasswordError] = useState<string | null>(null);
   40	  const { onLogin } = useAuth();
   41	  const navigate = useNavigate();
   42	
   43	  const form = useForm({
   44	    defaultValues: {
   45	      identifier: "",
   46	      password: "",
   47	    },
   48	    schema,
   49	  });
   50	
   51	  const handleSubmit = async (data: LoginFormData) => {
   52	    setError(null);
   53	    setNotice(null);
   54	    setIsLoading(true);
   55	
   56	    try {
   57	      const result = await postLogin(data);
   58	      onLogin(result.user);
   59	      if (result.user.mustChangePassword) { setMustChangePassword(true); return; }
   60	      setTimeout(() => navigate("/"), 200);
   61	    } catch (err) {
   62	      console.error("Login error:", err);
   63	      setError(
   64	        err instanceof Error ? err.message : "Login failed. Please try again."
   65	      );
   66	    } finally {
   67	      setIsLoading(false);
   68	    }
   69	  };
   70	
   71	  if (mustChangePassword) {
   72	    return <div className={styles.form}>
   73	      <h2>Set a new password</h2>
   74	      <p>Your administrator created this account. Choose a new password before continuing.</p>
   75	      {passwordError && <div className={styles.errorMessage}>{passwordError}</div>}
   76	      <Input type="password" autoComplete="new-password" placeholder="New password (12+ characters)" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
   77	      <Button disabled={isLoading || newPassword.length < 12} onClick={async () => { setIsLoading(true); setPasswordError(null); try { const response = await fetch("/_api/auth/change_temporary_password", { method:"POST", headers:{"Content-Type":"application/json"}, body:superjson.stringify({password:newPassword}) }); const data=superjson.parse<any>(await response.text()); if(!response.ok) throw new Error(data.error || "Password update failed"); setMustChangePassword(false); navigate("/"); } catch(error) { setPasswordError(error instanceof Error ? error.message : "Password update failed"); } finally { setIsLoading(false); } }}>Save new password</Button>
   78	    </div>;
   79	  }
   80	
   81	  // Keep "Forgot password?" reachable: it is the only way back in for an
   82	  // account without a working password (it works even when sign-up is closed).
   83	  if (resetting) {
   84	    return (
   85	      <PasswordResetForm
   86	        className={className}
   87	        defaultEmail={form.values.identifier.includes("@") ? form.values.identifier : ""}
   88	        onCancel={() => setResetting(false)}
   89	        onDone={() => {
   90	          setResetting(false);
   91	          setError(null);
   92	          setNotice("Password updated. Log in with your new password.");
   93	        }}
   94	      />
   95	    );
   96	  }
   97	
   98	  return (
   99	    <Form {...form}>
  100	      <form
  101	        onSubmit={form.handleSubmit(handleSubmit)}
  102	        className={`${styles.form} ${className || ""}`}
  103	      >
  104	        {notice && <div className={styles.noticeMessage}>{notice}</div>}
  105	        {error && <div className={styles.errorMessage}>{error}</div>}
  106	
  107	        <FormItem name="identifier">
  108	          <FormLabel>Email address or phone number</FormLabel>
  109	          <FormControl>
  110	            <Input
  111	              placeholder="Enter your email or phone number"
  112	              type="text"
  113	              autoComplete="username"
  114	              disabled={isLoading}
  115	              value={form.values.identifier}
  116	              onChange={(e) =>
  117	                form.setValues((prev) => ({ ...prev, identifier: e.target.value }))
  118	              }
  119	            />
  120	          </FormControl>
  121	          <FormMessage />
  122	        </FormItem>
  123	
  124	        <FormItem name="password">
  125	          <FormLabel>Password</FormLabel>
  126	          <FormControl>
  127	            <Input
  128	              type="password"
  129	              placeholder="••••••••"
  130	              autoComplete="current-password"
  131	              disabled={isLoading}
  132	              value={form.values.password}
  133	              onChange={(e) =>
  134	                form.setValues((prev) => ({
  135	                  ...prev,
  136	                  password: e.target.value,
  137	                }))
  138	              }
  139	            />
  140	          </FormControl>
  141	          <FormMessage />
  142	        </FormItem>
  143	
  144	        <button
  145	          type="button"
  146	          className={styles.forgotButton}
  147	          onClick={() => setResetting(true)}
  148	        >
  149	          Forgot password?
  150	        </button>
  151	
  152	        <Button
  153	          type="submit"
  154	          disabled={isLoading}
  155	          className={styles.submitButton}
  156	        >
  157	          {isLoading ? (
  158	            <span className={styles.loadingText}>
  159	              <Spinner className={styles.spinner} size="sm" />
  160	              Logging in...
  161	            </span>
  162	          ) : (
  163	            "Log In"
  164	          )}
  165	        </Button>
  166	      </form>
  167	    </Form>
  168	  );
  169	};
  170