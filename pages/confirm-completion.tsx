import React, { useMemo, useState } from "react";
import superjson from "superjson";
import styles from "./confirm-completion.module.css";

export default function ConfirmCompletionPage() {
  const token = useMemo(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") || "", []);
  const [decision, setDecision] = useState<"accepted" | "rejected">("accepted");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
   10	  const [result, setResult] = useState("");
   11	  const [error, setError] = useState("");
   12	  async function submit(e: React.FormEvent) {
   13	    e.preventDefault();
   14	    if (!token) { setError("This confirmation link is incomplete."); return; }
   15	    if (decision === "rejected" && feedback.trim().length < 5) { setError("Please describe the issue so our team can follow up."); return; }
   16	    setBusy(true); setError("");
   17	    try {
   18	      const response = await fetch("/_api/customer-completion", { method: "POST", headers: { "Content-Type": "application/json" }, body: superjson.stringify({ token, decision, feedback }) });
   19	      const data = superjson.parse<{ message?: string; error?: string }>(await response.text());
   20	      if (!response.ok) throw new Error(data.error || "Unable to submit your response.");
   21	      setResult(data.message || "Your response has been recorded.");
   22	    } catch (err) { setError(err instanceof Error ? err.message : "Unable to submit your response."); }
   23	    finally { setBusy(false); }
   24	  }
   25	  return <main className={styles.page}><section className={styles.panel}><img src="/_cdn/static/05fe1c67-a1c7-4a4a-a363-1ea4ccb8e98e-soft-information-technology-logo.png" alt="Soft Information Technology Ltd logo" style={{width:160,height:80,objectFit:"contain",background:"#fff",borderRadius:6}}/><div className={styles.brand}>SOFT INFORMATION TECHNOLOGY LTD</div><span className={styles.eyebrow}>SERVICE COMPLETION REVIEW</span><h1>Has the work been completed?</h1><p className={styles.intro}>Please review the service carried out by our engineer and let us know whether the work is complete. Your response will update the service request and notify our team.</p>
   26	    {result ? <div className={styles.success} role="status">{result}</div> : <form onSubmit={submit}>
   27	      <label className={styles.choice}><input type="radio" checked={decision === "accepted"} onChange={() => setDecision("accepted")} /> <span><b>Yes, I confirm completion</b><small>The work has been completed to my satisfaction.</small></span></label>
   28	      <label className={styles.choice}><input type="radio" checked={decision === "rejected"} onChange={() => setDecision("rejected")} /> <span><b>No, the work is not complete</b><small>I need the team to review or follow up.</small></span></label>
   29	      <label className={styles.feedback}>Feedback / additional comments<textarea value={feedback} onChange={e => setFeedback(e.target.value)} rows={4} placeholder="Share your feedback (required if you do not accept completion)" /></label>
   30	      {error && <p className={styles.error} role="alert">{error}</p>}
   31	      <button className={styles.submit} disabled={busy || !token}>{busy ? "Submitting…" : "Submit confirmation"}</button>
   32	    </form>}
   33	    <p className={styles.footer}>If you did not request this review, please contact Soft Information Technology Ltd through your usual support channel.</p>
   34	  </section></main>;
   35	}

