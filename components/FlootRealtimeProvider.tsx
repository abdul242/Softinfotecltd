import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  RealtimeClient,
   10	  RealtimeStatus,
   11	  type PresenceRoster,
   12	  type SubscriptionRefusal,
   13	} from "../helpers/RealtimeClient";
   14	import {
   15	  useQuery,
   16	  useQueryClient,
   17	  type QueryKey,
   18	  type UseQueryOptions,
   19	  type UseQueryResult,
   20	} from "@tanstack/react-query";
   21	import { channels } from "../helpers/realtimeChannels";
   22	import {
   23	  applyPeerStateMessage,
   24	  createThrottle,
   25	  prunePeerStates,
   26	  type PeerStates,
   27	} from "../helpers/realtimeLive";
   28	
   29	const RealtimeContext = createContext<RealtimeClient | null>(null);
   30	
   31	export const FlootRealtimeProvider: React.FC<{ children: React.ReactNode }> = ({
   32	  children,
   33	}) => {
   34	  const clientRef = useRef<RealtimeClient | null>(null);
   35	  if (clientRef.current === null) {
   36	    clientRef.current = new RealtimeClient();
   37	  }
   38	  useEffect(() => {
   39	    const client = clientRef.current!;
   40	    client.connect();
   41	    return () => client.close();
   42	  }, []);
   43	  return (
   44	    <RealtimeContext.Provider value={clientRef.current}>
   45	      {children}
   46	    </RealtimeContext.Provider>
   47	  );
   48	};
   49	
   50	export function useRealtimeClient(): RealtimeClient {
   51	  const client = useContext(RealtimeContext);
   52	  if (!client) {
   53	    throw new Error("useRealtimeClient must be used within <FlootRealtimeProvider>");
   54	  }
   55	  return client;
   56	}
   57	
   58	/** Subscribe a component to a channel for its lifetime. */
   59	export function useRealtimeChannel(
   60	  channel: string | null,
   61	  onMessage: (data: any) => void,
   62	) {
   63	  const client = useRealtimeClient();
   64	  const handlerRef = useRef(onMessage);
   65	  handlerRef.current = onMessage;
   66	  useEffect(() => {
   67	    if (!channel) return;
   68	    const unsub = client.subscribe(channel, (data) => handlerRef.current(data));
   69	    return unsub;
   70	  }, [client, channel]);
   71	}
   72	
   73	/** Re-run a callback after every (re)connect — refetch state lost while down. */
   74	export function useRealtimeReconnect(onReconnect: () => void) {
   75	  const client = useRealtimeClient();
   76	  const cbRef = useRef(onReconnect);
   77	  cbRef.current = onReconnect;
   78	  useEffect(() => client.onReconnect(() => cbRef.current()), [client]);
   79	}
   80	
   81	export function useRealtimeConnectionStatus(): RealtimeStatus {
   82	  const client = useRealtimeClient();
   83	  const [status, setStatus] = useState<RealtimeStatus>(client.getStatus());
   84	  useEffect(() => client.onStatus(setStatus), [client]);
   85	  return status;
   86	}
   87	
   88	/**
   89	 * Why the server refused this channel's subscription, or null. A refused
   90	 * channel receives nothing while the connection status still says
   91	 * "connected", so show it or log it instead of waiting for messages:
   92	 *   const refused = useRealtimeSubscriptionRefusal(channels.room(id));
   93	 *   if (refused?.reason === "not_granted") return <p>You don't have access to this room.</p>;
   94	 * "not_granted": _realtime/token does not grant the channel to this user.
   95	 * "limit_reached": this connection already holds 256 channels.
   96	 * It resets on reconnect, when a new token is fetched and the channel retried.
   97	 */
   98	export function useRealtimeSubscriptionRefusal(
   99	  channel: string | null,
  100	): SubscriptionRefusal | null {
  101	  const client = useRealtimeClient();
  102	  const [refusal, setRefusal] = useState<SubscriptionRefusal | null>(
  103	    channel ? client.getSubscriptionRefusal(channel) : null,
  104	  );
  105	  useEffect(() => {
  106	    if (!channel) {
  107	      setRefusal(null);
  108	      return;
  109	    }
  110	    const read = () => setRefusal(client.getSubscriptionRefusal(channel));
  111	    read();
  112	    const offRefused = client.onSubscriptionRefused((r) => {
  113	      if (r.channel === channel) read();
  114	    });
  115	    // A new socket clears refusals and asks again.
  116	    const offStatus = client.onStatus(read);
  117	    return () => {
  118	      offRefused();
  119	      offStatus();
  120	    };
  121	  }, [client, channel]);
  122	  return refusal;
  123	}
  124	
  125	const NO_MEMBERS: string[] = [];
  126	
  127	function usePresenceRoster(channel: string | null): PresenceRoster | null {
  128	  const client = useRealtimeClient();
  129	  const [roster, setRoster] = useState<PresenceRoster | null>(null);
  130	  useEffect(() => {
  131	    setRoster(null); // reset when the channel changes
  132	    if (!channel) return;
  133	    return client.subscribePresence(channel, setRoster);
  134	  }, [client, channel]);
  135	  return roster;
  136	}
  137	
  138	/**
  139	 * Presence roster for a channel — the userIds currently online. Pass a
  140	 * channels.presence(id) channel (the "__presence:" prefix is what enables presence
  141	 * on the server), an observer channel channels.presenceOf(id), or its batched
  142	 * form channels.presenceBatchOf(id); grant it in _realtime/token like any other
  143	 * channel. The server sends a full snapshot on (re)subscribe, then either every
  144	 * join/leave as it happens (presence / presenceOf) or one net update about every
  145	 * 30 seconds (presenceBatchOf). No polling; resyncs automatically on reconnect.
  146	 * Each member's userId is whatever your token endpoint set as the connection's
  147	 * userId — map it to a name/avatar from your own data.
  148	 *
  149	 *   const online = useRealtimePresence(channels.presence(roomId));
  150	 *   // -> ["u_alice", "u_bob"]
  151	 */
  152	export function useRealtimePresence(channel: string | null): string[] {
  153	  return usePresenceRoster(channel)?.members ?? NO_MEMBERS;
  154	}
  155	
  156	/**
  157	 * How many are online on a presence channel. On channels.presenceBatchOf(id) this
  158	 * is the server's count, refreshed with each update; elsewhere it is the roster's
  159	 * size. 0 until the first snapshot arrives.
  160	 *
  161	 *   const visitors = useRealtimePresenceCount(channels.presenceBatchOf("visitors"));
  162	 */
  163	export function useRealtimePresenceCount(channel: string | null): number {
  164	  return usePresenceRoster(channel)?.count ?? 0;
  165	}
  166	
  167	/**
  168	 * Announce this client as present in a channel WITHOUT receiving any presence
  169	 * traffic — the subject side of asymmetric presence. Subscribe to
  170	 * channels.presenceIn(id); observers watching channels.presenceOf(id) see this
  171	 * client join and leave, but this client receives nothing (no roster, no deltas).
  172	 * Costs one membership row; presence is released on unmount or socket drop. Grant
  173	 * the presenceIn(id) channel in _realtime/token. Use this for "let staff see who's
  174	 * online" without every user paying the roster firehose.
  175	 */
  176	export function useRealtimePresenceAnnounce(channel: string | null): void {
  177	  const client = useRealtimeClient();
  178	  useEffect(() => {
  179	    if (!channel) return;
  180	    // __presence_in: channels never deliver to the subject, so this no-op handler
  181	    // only registers membership; the returned unsub releases presence.
  182	    const unsub = client.subscribe(channel, () => {});
  183	    return unsub;
  184	  }, [client, channel]);
  185	}
  186	
  187	/**
  188	 * A send function that sends at most once per intervalMs (first call at once,
  189	 * then the newest data at the end of each interval). Use it for anything fired
  190	 * on every input event — a typing indicator, a live preview — instead of
  191	 * calling client.send per keystroke, which is one request to your backend each:
  192	 *
  193	 *   const sendTyping = useRealtimeThrottledSend(channels.room(roomId), 2000);
  194	 *   <input onChange={(e) => { setText(e.target.value); sendTyping({ type: "typing" }); }} />
  195	 *
  196	 * Receivers show "typing…" until ~3 s after the last message. A pending send
  197	 * is dropped when the component unmounts or the channel changes.
  198	 */
  199	export function useRealtimeThrottledSend(
  200	  channel: string | null,
  201	  intervalMs: number = 1000,
  202	): (data: unknown) => void {
  203	  const client = useRealtimeClient();
  204	  const sender = React.useMemo(
  205	    () => (channel ? client.throttledSender(channel, intervalMs) : null),
  206	    [client, channel, intervalMs],
  207	  );
  208	  useEffect(() => () => sender?.cancel(), [sender]);
  209	  return React.useCallback((data: unknown) => sender?.send(data), [sender]);
  210	}
  211	
  212	// ── React Query integration ──────────────────────────────────────────────────
  213	// Bridge realtime messages into the React Query cache. Pair with
  214	// useQuery({ queryKey, queryFn, staleTime: Infinity }) so RQ's stale timer doesn't
  215	// ALSO refetch. Pattern for streams/chat: PATCH each message in as it arrives
  216	// (useRealtimeCache, no network), then a SINGLE reconcile fetch when the response
  217	// completes (stream done / reply finished / convo switch) — that's good +
  218	// encouraged. Just don't refetch per message.
  219	
  220	// Debounced signal -> refetch. The right tool for a bare "something changed"
  221	// message that carries no data (or when you need server-recomputed fields). For
  222	// data-carrying streams, patch with useRealtimeCache + one reconcile fetch at the
  223	// end instead — don't refetch per message.
  224	export function useRealtimeInvalidation(
  225	  channel: string | null,
  226	  queryKey: QueryKey,
  227	  debounceMs: number = 250,
  228	) {
  229	  const qc = useQueryClient();
  230	  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  231	  useRealtimeChannel(channel, () => {
  232	    if (timer.current) clearTimeout(timer.current);
  233	    timer.current = setTimeout(() => {
  234	      qc.invalidateQueries({ queryKey });
  235	    }, debounceMs);
  236	  });
  237	}
  238	
  239	// PATCH the cache with the message's data — no network. apply() merges the message
  240	// in (append a chat/stream token, merge a row, bump a count). Instant; keep apply
  241	// idempotent so a re-delivered message doesn't double-apply. For streams/chat:
  242	// patch each token, then ONE reconcile fetch (invalidateQueries) when the response
  243	// finishes — that end fetch is encouraged.
  244	export function useRealtimeCache<TData = unknown, TMsg = any>(
  245	  channel: string | null,
  246	  queryKey: QueryKey,
  247	  apply: (prev: TData | undefined, msg: TMsg) => TData,
  248	) {
  249	  const qc = useQueryClient();
  250	  const applyRef = useRef(apply);
  251	  applyRef.current = apply;
  252	  useRealtimeChannel(channel, (msg: TMsg) => {
  253	    qc.setQueryData<TData>(queryKey, (prev) => applyRef.current(prev, msg));
  254	  });
  255	}
  256	
  257	// RECONNECT -> resync. Realtime is at-most-once, so messages sent while the socket
  258	// was down are lost; invalidate queryKeys on (re)connect to catch up. Pair with
  259	// useRealtimeInvalidation / useRealtimeCache.
  260	//
  261	// Two guards make this safe at scale (don't remove them):
  262	//  - DEBOUNCE: at most one resync per minIntervalMs, so a flaky network or rapid
  263	//    tab-flicks (each a reconnect) collapse into ONE refetch instead of hammering
  264	//    the backend — this is also what keeps it under the dev "backend called too
  265	//    frequently" guard (which trips at ~20 calls to one endpoint in 5s).
  266	//  - JITTER: the refetch is delayed a random 0..jitterMs, so a fleet-wide reconnect
  267	//    (a deploy / CDN blip drops everyone at once) doesn't stampede your backend
  268	//    synchronously — each client refetches at a slightly different moment.
  269	export function useRealtimeResync(
  270	  queryKeys: QueryKey[],
  271	  opts: { minIntervalMs?: number; jitterMs?: number } = {},
  272	) {
  273	  const { minIntervalMs = 10_000, jitterMs = 3_000 } = opts;
  274	  const qc = useQueryClient();
  275	  const keysRef = useRef(queryKeys);
  276	  keysRef.current = queryKeys;
  277	  const lastAtRef = useRef(0);
  278	  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  279	  useRealtimeReconnect(() => {
  280	    const now = Date.now();
  281	    if (now - lastAtRef.current < minIntervalMs) return; // coalesce rapid reconnects
  282	    lastAtRef.current = now;
  283	    if (timerRef.current) clearTimeout(timerRef.current);
  284	    timerRef.current = setTimeout(() => {
  285	      timerRef.current = null;
  286	      for (const key of keysRef.current) qc.invalidateQueries({ queryKey: key });
  287	    }, Math.floor(Math.random() * jitterMs));
  288	  });
  289	  useEffect(
  290	    () => () => {
  291	      if (timerRef.current) clearTimeout(timerRef.current);
  292	    },
  293	    [],
  294	  );
  295	}
  296	
  297	// One call for a query kept live by a realtime channel — it bundles the useQuery and
  298	// the subscription, so you can't forget to subscribe.
  299	//
  300	// - apply:       patch the cache from each message (preferred — no network). prev is
  301	//                the loaded query data, never undefined; a message that beats the
  302	//                first fetch refetches instead, so nothing is lost.
  303	// - reconcileOn: when a message matches, refetch the authoritative state once
  304	//                (debounced). Combine them for an AI agent chat — stream token
  305	//                deltas through apply, then send { type: "done" } and reconcileOn
  306	//                the canonical copy (final formatting, persisted message/tool ids).
  307	// Omit both and every message triggers a debounced refetch.
  308	export function useRealtimeQuery<TData = unknown, TMsg = any>(
  309	  opts: {
  310	    queryKey: QueryKey;
  311	    queryFn: () => Promise<TData>;
  312	    channel: string | null;
  313	    apply?: (prev: TData, msg: TMsg) => TData;
  314	    reconcileOn?: (msg: TMsg) => boolean;
  315	  } & Omit<UseQueryOptions<TData, Error, TData>, "queryKey" | "queryFn">,
  316	): UseQueryResult<TData, Error> {
  317	  const { queryKey, queryFn, channel, apply, reconcileOn, ...rest } = opts;
  318	  const qc = useQueryClient();
  319	  const query = useQuery<TData, Error, TData>({
  320	    queryKey,
  321	    queryFn,
  322	    staleTime: Infinity, // realtime is the freshness mechanism, not RQ's stale timer
  323	    // Catch up on remount: while unmounted, this query's subscription is torn down,
  324	    // so messages sent in that window are missed. staleTime:Infinity won't refetch
  325	    // on remount, and useRealtimeResync only fires on socket reconnect (not a
  326	    // navigate-away-and-back where the socket stayed up) — so force a refetch.
  327	    refetchOnMount: "always",
  328	    ...rest,
  329	  });
  330	
  331	  const applyRef = useRef(apply);
  332	  applyRef.current = apply;
  333	  const reconcileRef = useRef(reconcileOn);
  334	  reconcileRef.current = reconcileOn;
  335	  const keyRef = useRef(queryKey);
  336	  keyRef.current = queryKey;
  337	  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  338	
  339	  const scheduleRefetch = () => {
  340	    if (debounceRef.current) clearTimeout(debounceRef.current);
  341	    debounceRef.current = setTimeout(
  342	      () => qc.invalidateQueries({ queryKey: keyRef.current }),
  343	      250,
  344	    );
  345	  };
  346	
  347	  useRealtimeChannel(channel, (msg: TMsg) => {
  348	    if (applyRef.current) {
  349	      const prev = qc.getQueryData<TData>(keyRef.current);
  350	      if (prev === undefined) {
  351	        // Message beat the initial fetch — no base state to patch. Refetch so the
  352	        // change isn't lost to the load race (rather than dropping it).
  353	        scheduleRefetch();
  354	      } else {
  355	        qc.setQueryData<TData>(keyRef.current, applyRef.current(prev, msg));
  356	      }
  357	    }
  358	    // Reconcile when reconcileOn matches; with no reconcileOn, keep the default
  359	    // (refetch per message only when there's no apply to patch with).
  360	    const wantRefetch = reconcileRef.current
  361	      ? reconcileRef.current(msg)
  362	      : !applyRef.current;
  363	    if (wantRefetch) scheduleRefetch();
  364	  });
  365	  useEffect(
  366	    () => () => {
  367	      if (debounceRef.current) clearTimeout(debounceRef.current);
  368	    },
  369	    [],
  370	  );
  371	  // Catch up on messages missed while the socket was down.
  372	  useRealtimeResync([queryKey]);
  373	  return query;
  374	}
  375	
  376	// ── Live queries ─────────────────────────────────────────────────────────────
  377	// A query the backend keeps up to date. The channel comes from the query key
  378	// (channels.query(queryKey)), so only clients holding THIS query hear about it:
  379	//
  380	//   // backend, after the write:
  381	//   await publishQuery(["team-board", teamNumber], board);   // push the new data
  382	//   // or, when each viewer sees a different shape of it:
  383	//   await invalidateQuery(["team-board", teamNumber]);       // "refetch it"
  384	//
  385	//   // frontend:
  386	//   const board = useLiveQuery({ queryKey: ["team-board", teamNumber], queryFn: ... });
  387	//
  388	// A pushed value replaces the cache (no request). An invalidate refetches, at
  389	// most once per refetchThrottleMs however many arrive (a quiz where 45 answers
  390	// land in 15 s costs each screen ~15 refetches, not 45). Grant the channel in
  391	// _realtime/token by the key's first segment ("q:team-board:*") to the users
  392	// who may see that data: the grant is what decides who receives a push.
  393	export function useLiveQuery<TData = unknown>(
  394	  opts: {
  395	    queryKey: readonly unknown[];
  396	    queryFn: () => Promise<TData>;
  397	    refetchThrottleMs?: number;
  398	  } & Omit<UseQueryOptions<TData, Error, TData>, "queryKey" | "queryFn">,
  399	): UseQueryResult<TData, Error> {
  400	  const { queryKey, queryFn, refetchThrottleMs = 1000, ...rest } = opts;
  401	  const qc = useQueryClient();
  402	  const channel = channels.query(queryKey);
  403	  const query = useQuery<TData, Error, TData>({
  404	    queryKey: queryKey as QueryKey,
  405	    queryFn,
  406	    staleTime: Infinity, // pushes keep it fresh, not React Query's stale timer
  407	    refetchOnMount: "always", // catch up on what was missed while unmounted
  408	    ...rest,
  409	  });
  410	  const keyRef = useRef(queryKey);
  411	  keyRef.current = queryKey;
  412	  const throttle = React.useMemo(
  413	    () =>
  414	      createThrottle(() => {
  415	        void qc.invalidateQueries({ queryKey: keyRef.current as QueryKey, exact: true });
  416	      }, refetchThrottleMs),
  417	    [qc, channel, refetchThrottleMs],
  418	  );
  419	  useEffect(() => () => throttle.cancel(), [throttle]);
  420	  useRealtimeChannel(channel, (msg: any) => {
  421	    if (!msg || typeof msg !== "object") return;
  422	    if (msg.__floot === "query") {
  423	      // A fetch still in flight would overwrite the newer pushed value.
  424	      void qc.cancelQueries({ queryKey: keyRef.current as QueryKey, exact: true });
  425	      qc.setQueryData<TData>(keyRef.current as QueryKey, msg.data as TData);
  426	    } else if (msg.__floot === "invalidate") {
  427	      throttle.trigger();
  428	    }
  429	  });
  430	  useRealtimeResync([queryKey as QueryKey]);
  431	  return query;
  432	}
  433	
  434	// ── Shared ephemeral state ───────────────────────────────────────────────────
  435	// State that peers should see but nobody saves: who is typing in which field,
  436	// who is ready, a cursor, a selection. One side sets it, others watch it:
  437	//
  438	//   useSharedState(channels.state(docId), "typing", focused ? { field } : null);
  439	//   const typing = usePeerStates<{ field: string }>(channels.state(docId), "typing");
  440	//   // -> { "<userId>": { field: "body" }, ... }
  441	//
  442	// useSharedState sends only when the value CHANGES (plus a refresh every
  443	// refreshMs while it is set, so late watchers and expiry work), never per
  444	// keystroke or per render. Setting null clears it; unmount clears it. It does
  445	// not subscribe, so a sender receives nothing: only screens that call
  446	// usePeerStates get the traffic. Peers that stop refreshing (a closed tab)
  447	// drop out after ttlMs. "from" is this connection's userId from
  448	// _realtime/token; treat shared state as presentation, never as an
  449	// authorization decision. Sends ride your _realtime/send endpoint (enable it).
  450	export function useSharedState(
  451	  channel: string | null,
  452	  key: string,
  453	  value: unknown,
  454	  opts: { refreshMs?: number } = {},
  455	): void {
  456	  const { refreshMs = 20_000 } = opts;
  457	  const client = useRealtimeClient();
  458	  const status = useRealtimeConnectionStatus();
  459	  const serialized = value === null || value === undefined ? null : JSON.stringify(value);
  460	  const sentRef = useRef<{ channel: string; serialized: string } | null>(null);
  461	
  462	  useEffect(() => {
  463	    const from = client.getUserId();
  464	    if (!channel || !from || status !== "connected") return;
  465	    const send = (v: unknown) =>
  466	      client
  467	        .send(channel, { __floot: "state", key, from, value: v }, { coalesceKey: "__state:" + key })
  468	        .catch(() => {});
  469	    if (serialized === null) {
  470	      if (sentRef.current) send(null);
  471	      sentRef.current = null;
  472	      return;
  473	    }
  474	    if (
  475	      !sentRef.current ||
  476	      sentRef.current.channel !== channel ||
  477	      sentRef.current.serialized !== serialized
  478	    ) {
  479	      send(JSON.parse(serialized));
  480	      sentRef.current = { channel, serialized };
  481	    }
  482	    const timer = setInterval(() => send(JSON.parse(serialized)), refreshMs);
  483	    return () => clearInterval(timer);
  484	  }, [client, channel, key, serialized, refreshMs, status]);
  485	
  486	  // Clear on unmount or when the channel/key changes.
  487	  useEffect(() => {
  488	    return () => {
  489	      const from = client.getUserId();
  490	      if (channel && from && sentRef.current) {
  491	        client.send(channel, { __floot: "state", key, from, value: null }).catch(() => {});
  492	      }
  493	      sentRef.current = null;
  494	    };
  495	  }, [client, channel, key]);
  496	}
  497	
  498	export function usePeerStates<T = unknown>(
  499	  channel: string | null,
  500	  key: string,
  501	  opts: { ttlMs?: number } = {},
  502	): Record<string, T> {
  503	  const { ttlMs = 50_000 } = opts;
  504	  const client = useRealtimeClient();
  505	  const [states, setStates] = useState<PeerStates<T>>({});
  506	  useEffect(() => setStates({}), [channel, key]);
  507	  useRealtimeChannel(channel, (msg: unknown) => {
  508	    setStates((prev) => applyPeerStateMessage(prev, msg, key, client.getUserId(), Date.now()));
  509	  });
  510	  useEffect(() => {
  511	    const timer = setInterval(
  512	      () => setStates((prev) => prunePeerStates(prev, Date.now(), ttlMs)),
  513	      Math.min(5_000, ttlMs),
  514	    );
  515	    return () => clearInterval(timer);
  516	  }, [ttlMs]);
  517	  return React.useMemo(() => {
  518	    const out: Record<string, T> = {};
  519	    for (const [from, entry] of Object.entries(states)) out[from] = entry.value;
  520	    return out;
  521	  }, [states]);
  522	}
  523