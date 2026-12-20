import React, { useState } from "react";
import { z } from "zod";
import {
  Form,
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
  useForm,
   10	} from "./Form";
   11	import { Input } from "./Input";
   12	import { Button } from "./Button";
   13	import styles from "./PasswordResetForm.module.css";
   14	import {
   15	  schema as requestSchema,
   16	  postRequestPasswordReset,
   17	} from "../endpoints/auth/request_password_reset_POST.schema";
   18	import { postResetPassword } from "../endpoints/auth/reset_password_POST.schema";
   19	
   20	const codeSchema = z.object({
   21	  code: z.string().trim().min(1, "Enter the code from the email"),
   22	  newPassword: z.string().min(8, "Use at least 8 characters"),
   23	  confirmPassword: z.string().min(1, "Repeat the new password"),
   24	});
   25	
   26	interface PasswordResetFormProps {
   27	  className?: string;
   28	  defaultEmail?: string;
   29	  /** Called after the password was changed (e.g. go back to the login form). */
   30	  onDone: () => void;
   31	  onCancel: () => void;
   32	}
   33	
   34	export const PasswordResetForm: React.FC<PasswordResetFormProps> = ({
   35	  className,
   36	  defaultEmail = "",
   37	  onDone,
   38	  onCancel,
   39	}) => {
   40	  const [sentTo, setSentTo] = useState<string | null>(null);
   41	  const [isLoading, setIsLoading] = useState(false);
   42	  const [error, setError] = useState<string | null>(null);
   43	
   44	  const emailForm = useForm({
   45	    defaultValues: { email: defaultEmail },
   46	    schema: requestSchema,
   47	  });
   48	  const codeForm = useForm({
   49	    defaultValues: { code: "", newPassword: "", confirmPassword: "" },
   50	    schema: codeSchema,
   51	  });
   52	
   53	  const sendCode = async (email: string) => {
   54	    setError(null);
   55	    setIsLoading(true);
   56	    try {
   57	      await postRequestPasswordReset({ email });
   58	      setSentTo(email);
   59	    } catch (err) {
   60	      setError(err instanceof Error ? err.message : "Could not send a reset code");
   61	    } finally {
   62	      setIsLoading(false);
   63	    }
   64	  };
   65	
   66	  const resetPassword = async (data: z.infer<typeof codeSchema>) => {
   67	    if (!sentTo) return;
   68	    if (data.newPassword !== data.confirmPassword) {
   69	      setError("The two passwords do not match.");
   70	      return;
   71	    }
   72	    setError(null);
   73	    setIsLoading(true);
   74	    try {
   75	      await postResetPassword({
   76	        email: sentTo,
   77	        code: data.code,
   78	        newPassword: data.newPassword,
   79	      });
   80	      onDone();
   81	    } catch (err) {
   82	      setError(err instanceof Error ? err.message : "Could not reset the password");
   83	    } finally {
   84	      setIsLoading(false);
   85	    }
   86	  };
   87	
   88	  if (!sentTo) {
   89	    return (
   90	      <Form {...emailForm}>
   91	        <form
   92	          onSubmit={emailForm.handleSubmit((data) => sendCode(data.email))}
   93	          className={`${styles.form} ${className || ""}`}
   94	        >
   95	          <p className={styles.intro}>
   96	            Enter your account email and we will send you a code to choose a new
   97	            password.
   98	          </p>
   99	          {error && <div className={styles.errorMessage}>{error}</div>}
  100	          <FormItem name="email">
  101	            <FormLabel>Email</FormLabel>
  102	            <FormControl>
  103	              <Input
  104	                type="email"
  105	                autoComplete="email"
  106	                placeholder="your@email.com"
  107	                disabled={isLoading}
  108	                value={emailForm.values.email}
  109	                onChange={(e) =>
  110	                  emailForm.setValues((prev) => ({ ...prev, email: e.target.value }))
  111	                }
  112	              />
  113	            </FormControl>
  114	            <FormMessage />
  115	          </FormItem>
  116	          <Button type="submit" disabled={isLoading} className={styles.submitButton}>
  117	            {isLoading ? "Sending..." : "Send code"}
  118	          </Button>
  119	          <button type="button" className={styles.linkButton} onClick={onCancel}>
  120	            Back to log in
  121	          </button>
  122	        </form>
  123	      </Form>
  124	    );
  125	  }
  126	
  127	  return (
  128	    <Form {...codeForm}>
  129	      <form
  130	        onSubmit={codeForm.handleSubmit(resetPassword)}
  131	        className={`${styles.form} ${className || ""}`}
  132	      >
  133	        <p className={styles.intro}>
  134	          If an account exists for {sentTo}, a code is on its way. It expires in
  135	          15 minutes.
  136	        </p>
  137	        {error && <div className={styles.errorMessage}>{error}</div>}
  138	        <FormItem name="code">
  139	          <FormLabel>Code</FormLabel>
  140	          <FormControl>
  141	            <Input
  142	              inputMode="numeric"
  143	              autoComplete="one-time-code"
  144	              placeholder="12345678"
  145	              disabled={isLoading}
  146	              value={codeForm.values.code}
  147	              onChange={(e) =>
  148	                codeForm.setValues((prev) => ({ ...prev, code: e.target.value }))
  149	              }
  150	            />
  151	          </FormControl>
  152	          <FormMessage />
  153	        </FormItem>
  154	        <FormItem name="newPassword">
  155	          <FormLabel>New password</FormLabel>
  156	          <FormControl>
  157	            <Input
  158	              type="password"
  159	              autoComplete="new-password"
  160	              disabled={isLoading}
  161	              value={codeForm.values.newPassword}
  162	              onChange={(e) =>
  163	                codeForm.setValues((prev) => ({ ...prev, newPassword: e.target.value }))
  164	              }
  165	            />
  166	          </FormControl>
  167	          <FormMessage />
  168	        </FormItem>
  169	        <FormItem name="confirmPassword">
  170	          <FormLabel>Repeat new password</FormLabel>
  171	          <FormControl>
  172	            <Input
  173	              type="password"
  174	              autoComplete="new-password"
  175	              disabled={isLoading}
  176	              value={codeForm.values.confirmPassword}
  177	              onChange={(e) =>
  178	                codeForm.setValues((prev) => ({
  179	                  ...prev,
  180	                  confirmPassword: e.target.value,
  181	                }))
  182	              }
  183	            />
  184	          </FormControl>
  185	          <FormMessage />
  186	        </FormItem>
  187	        <Button type="submit" disabled={isLoading} className={styles.submitButton}>
  188	          {isLoading ? "Saving..." : "Set new password"}
  189	        </Button>
  190	        <button
  191	          type="button"
  192	          className={styles.linkButton}
  193	          disabled={isLoading}
  194	          onClick={() => sendCode(sentTo)}
  195	        >
  196	          Send a new code
  197	        </button>
  198	        <button type="button" className={styles.linkButton} onClick={onCancel}>
  199	          Back to log in
  200	        </button>
  201	      </form>
  202	    </Form>
  203	  );
  204	};
  205	

