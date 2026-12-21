import React, { useState } from "react";
import { z } from "zod";
import { useNavigate } from "react-router-dom";
import {
  Form,
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
  useForm,
} from "./Form";
import { Input } from "./Input";
import { Button } from "./Button";
import { Spinner } from "./Spinner";
import { PasswordResetForm } from "./PasswordResetForm";
import styles from "./PasswordLoginForm.module.css";
import {
  schema,
  postLogin,
} from "../endpoints/auth/login_with_password_POST.schema";
import { useAuth } from "../helpers/useAuth";
import superjson from "superjson";

export type LoginFormData = z.infer<typeof schema>;

interface PasswordLoginFormProps {
  className?: string;
}

export const PasswordLoginForm: React.FC<PasswordLoginFormProps> = ({
  className,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const { onLogin } = useAuth();
  const navigate = useNavigate();

  const form = useForm({
    defaultValues: {
      identifier: "",
      password: "",
    },
    schema,
  });

  const handleSubmit = async (data: LoginFormData) => {
    setError(null);
    setNotice(null);
    setIsLoading(true);

    try {
      const result = await postLogin(data);
      onLogin(result.user);
      if (result.user.mustChangePassword) { setMustChangePassword(true); return; }
      setTimeout(() => navigate("/"), 200);
    } catch (err) {
      console.error("Login error:", err);
      setError(
        err instanceof Error ? err.message : "Login failed. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (mustChangePassword) {
    return <div className={styles.form}>
      <h2>Set a new password</h2>
      <p>Your administrator created this account. Choose a new password before continuing.</p>
      {passwordError && <div className={styles.errorMessage}>{passwordError}</div>}
      <Input type="password" autoComplete="new-password" placeholder="New password (12+ characters)" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
      <Button disabled={isLoading || newPassword.length < 12} onClick={async () => { setIsLoading(true); setPasswordError(null); try { const response = await fetch("/_api/auth/change_temporary_password", { method:"POST", headers:{"Content-Type":"application/json"}, body:superjson.stringify({password:newPassword}) }); const data=superjson.parse<any>(await response.text()); if(!response.ok) throw new Error(data.error || "Password update failed"); setMustChangePassword(false); navigate("/"); } catch(error) { setPasswordError(error instanceof Error ? error.message : "Password update failed"); } finally { setIsLoading(false); } }}>Save new password</Button>
    </div>;
  }

  // Keep "Forgot password?" reachable: it is the only way back in for an
  // account without a working password (it works even when sign-up is closed).
  if (resetting) {
    return (
      <PasswordResetForm
        className={className}
        defaultEmail={form.values.identifier.includes("@") ? form.values.identifier : ""}
        onCancel={() => setResetting(false)}
        onDone={() => {
          setResetting(false);
          setError(null);
          setNotice("Password updated. Log in with your new password.");
        }}
      />
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className={`${styles.form} ${className || ""}`}
      >
        {notice && <div className={styles.noticeMessage}>{notice}</div>}
        {error && <div className={styles.errorMessage}>{error}</div>}

        <FormItem name="identifier">
          <FormLabel>Email address or phone number</FormLabel>
          <FormControl>
            <Input
              placeholder="Enter your email or phone number"
              type="text"
              autoComplete="username"
              disabled={isLoading}
              value={form.values.identifier}
              onChange={(e) =>
                form.setValues((prev) => ({ ...prev, identifier: e.target.value }))
              }
            />
          </FormControl>
          <FormMessage />
        </FormItem>

        <FormItem name="password">
          <FormLabel>Password</FormLabel>
          <FormControl>
            <Input
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              disabled={isLoading}
              value={form.values.password}
              onChange={(e) =>
                form.setValues((prev) => ({
                  ...prev,
                  password: e.target.value,
                }))
              }
            />
          </FormControl>
          <FormMessage />
        </FormItem>

        <button
          type="button"
          className={styles.forgotButton}
          onClick={() => setResetting(true)}
        >
          Forgot password?
        </button>

        <Button
          type="submit"
          disabled={isLoading}
          className={styles.submitButton}
        >
          {isLoading ? (
            <span className={styles.loadingText}>
              <Spinner className={styles.spinner} size="sm" />
              Logging in...
            </span>
          ) : (
            "Log In"
          )}
        </Button>
      </form>
    </Form>
  );
};
  170