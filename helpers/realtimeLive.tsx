// Pure helpers for Floot Realtime live queries and shared state. No imports, so
// the backend and the browser both use it.
//
// Message shapes on a live-query channel (published by @floot/realtime's
// publishQuery / invalidateQuery):
//   { __floot: "query", data }   the query's new data: replace the cache with it
//   { __floot: "invalidate" }    the data changed: refetch (throttled)
// and on a shared-state channel (useSharedState / usePeerStates):
//   { __floot: "state", key, from, value }   value null = cleared
   10	
   11	/**
   12	 * The realtime channel of a live query, derived from its React Query key:
   13	 * ["team-board", 3] -> "q:team-board:3". Grant it in _realtime/token by its
   14	 * first segment, e.g. "q:team-board:*" (or one id: "q:team-board:3"); only
   15	 * connections granted the channel receive the query's pushed data.
   16	 */
   17	export function queryChannel(queryKey: readonly unknown[]): string {
   18	  const parts = queryKey.map((part) => {
   19	    const text = part !== null && typeof part === "object" ? JSON.stringify(part) : String(part);
   20	    return encodeURIComponent(text).replace(
   21	      /[!'()*~]/g,
   22	      (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
   23	    );
   24	  });
   25	  return "q:" + parts.join(":");
   26	}
   27	
   28	/**
   29	 * Run fn at most once per intervalMs: the first trigger runs at once, triggers
   30	 * inside the interval collapse into one run at its end. A burst of 45
   31	 * "invalidate" signals during a quiz question becomes ~1 refetch per second per
   32	 * client instead of 45.
   33	 */
   34	export function createThrottle(
   35	  fn: () => void,
   36	  intervalMs: number,
   37	): { trigger: () => void; cancel: () => void } {
   38	  let lastRunAt = -Infinity;
   39	  let timer: ReturnType<typeof setTimeout> | null = null;
   40	  const run = () => {
   41	    lastRunAt = Date.now();
   42	    fn();
   43	  };
   44	  return {
   45	    trigger: () => {
   46	      if (timer) return; // a trailing run is already scheduled
   47	      const wait = lastRunAt + intervalMs - Date.now();
   48	      if (wait <= 0) {
   49	        run();
   50	        return;
   51	      }
   52	      timer = setTimeout(() => {
   53	        timer = null;
   54	        run();
   55	      }, wait);
   56	    },
   57	    cancel: () => {
   58	      if (timer) clearTimeout(timer);
   59	      timer = null;
   60	    },
   61	  };
   62	}
   63	
   64	export type PeerStates<T> = Record<string, { value: T; seenAt: number }>;
   65	
   66	/**
   67	 * Fold one message into the peers' states for key. Returns the same object
   68	 * when nothing changed (so React skips a render). Ignores this client's own
   69	 * messages and other keys.
   70	 */
   71	export function applyPeerStateMessage<T>(
   72	  states: PeerStates<T>,
   73	  msg: unknown,
   74	  key: string,
   75	  me: string | null,
   76	  now: number,
   77	): PeerStates<T> {
   78	  if (!msg || typeof msg !== "object") return states;
   79	  const m = msg as { __floot?: unknown; key?: unknown; from?: unknown; value?: unknown };
   80	  if (m.__floot !== "state" || m.key !== key) return states;
   81	  if (typeof m.from !== "string" || !m.from || m.from === me) return states;
   82	  if (m.value === null || m.value === undefined) {
   83	    if (!(m.from in states)) return states;
   84	    const next = { ...states };
   85	    delete next[m.from];
   86	    return next;
   87	  }
   88	  return { ...states, [m.from]: { value: m.value as T, seenAt: now } };
   89	}
   90	
   91	/** Drop peers not heard from within ttlMs (a closed tab sends no "cleared"). */
   92	export function prunePeerStates<T>(
   93	  states: PeerStates<T>,
   94	  now: number,
   95	  ttlMs: number,
   96	): PeerStates<T> {
   97	  let changed = false;
   98	  const next: PeerStates<T> = {};
   99	  for (const [from, entry] of Object.entries(states)) {
  100	    if (now - entry.seenAt < ttlMs) next[from] = entry;
  101	    else changed = true;
  102	  }
  103	  return changed ? next : states;
  104	}
  105	

