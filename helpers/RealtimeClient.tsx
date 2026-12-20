// Reconnecting Floot Realtime client (browser). Connects to the wss endpoint
// returned by the _realtime/token response (cross-origin is fine — the token
// rides the query string), refreshes its token, auto-reconnects with
// exponential backoff + jitter, heartbeats under API Gateway's 10-min idle
// timeout, reconnects a socket that stopped delivering (see "Liveness" below),
// and re-subscribes on reconnect. Messages are at-most-once — use
// onReconnect() to refetch any state that may have changed while disconnected.
//
// Every token fetch and every send is a request to YOUR backend, billed to the
   10	// app, so the client keeps them bounded on its own:
   11	//  - one connection attempt at a time: connect() is a no-op while connecting,
   12	//    connected or waiting to retry, so app code may call it freely;
   13	//  - the backoff only resets after a connection stayed up for a minute, so a
   14	//    socket that opens and drops at once still backs off (up to a minute);
   15	//  - a 401/403 from _realtime/token (signed out) is retried slowly, from 30 s
   16	//    up to every 10 minutes. Call connect() right after sign-in to connect at
   17	//    once (at most one attempt per 10 s);
   18	//  - send() batches: messages sent while a send request is in flight, or within
   19	//    50 ms, go up together in one request.
   20	// The provider connects on mount; app code does not need to call connect().
   21	
   22	import { postRealtimeToken } from "../endpoints/_realtime/token_POST.schema";
   23	import { postRealtimeSend } from "../endpoints/_realtime/send_POST.schema";
   24	import { postRealtimeLastseen } from "../endpoints/_realtime/lastseen_POST.schema";
   25	
   26	export type RealtimeStatus = "connecting" | "connected" | "disconnected";
   27	type Handler = (data: any) => void;
   28	// The current roster of a presence channel. count is the server's number on a
   29	// batched channel (presenceBatchOf) and members.length everywhere else.
   30	export type PresenceRoster = { members: string[]; count: number };
   31	// The server refused a subscribe: the channel is not in this connection's token
   32	// grant ("not_granted"), it already holds the most channels a connection may
   33	// ("limit_reached", 256), or the name is not allowed ("invalid_channel", e.g. it
   34	// has a "#"). Nothing arrives on a refused channel.
   35	export type SubscriptionRefusal = {
   36	  channel: string;
   37	  reason: "not_granted" | "limit_reached" | "invalid_channel" | (string & {});
   38	};
   39	type QueuedSend = {
   40	  channel: string;
   41	  data: unknown;
   42	  coalesceKey?: string;
   43	  waiters: { resolve: () => void; reject: (e: unknown) => void }[];
   44	};
   45	
   46	export class RealtimeClient {
   47	  private ws: WebSocket | null = null;
   48	  private channels = new Map<string, Set<Handler>>();
   49	  // Presence handlers are tracked separately from data handlers but share the
   50	  // same underlying channel subscription. They receive the whole roster, which
   51	  // the client keeps per channel, so a second component watching the same
   52	  // channel gets it at once instead of waiting for (or re-requesting) a snapshot.
   53	  private presenceChannels = new Map<string, Set<Handler>>();
   54	  private rosters = new Map<string, Set<string>>();
   55	  private rosterCounts = new Map<string, number>();
   56	  // Subscribes the server refused on the current socket (its token). Cleared on
   57	  // every new socket, which fetches a new token and re-subscribes.
   58	  private refusals = new Map<string, SubscriptionRefusal>();
   59	  private refusalListeners = new Set<(r: SubscriptionRefusal) => void>();
   60	  private status: RealtimeStatus = "disconnected";
   61	  private statusListeners = new Set<(s: RealtimeStatus) => void>();
   62	  private reconnectListeners = new Set<() => void>();
   63	  private delay = 500;
   64	  private readonly maxDelay = 60 * 1000;
   65	  // The backoff resets only after a connection stayed open this long.
   66	  private readonly stableAfterMs = 60 * 1000;
   67	  private connectedAt = 0;
   68	  // Signed out (401/403 from _realtime/token): retried slowly, never in a loop.
   69	  private authBlocked = false;
   70	  private authDelay = 30 * 1000;
   71	  private readonly maxAuthDelay = 10 * 60 * 1000;
   72	  private readonly authRetryFloorMs = 10 * 1000;
   73	  private lastAttemptAt = 0;
   74	  private reconnectAt = 0;
   75	  // Bumped by every open() and close(): an attempt whose token arrives after a
   76	  // newer attempt (or a close) started is dropped instead of opening a socket.
   77	  private attempt = 0;
   78	  // Outgoing messages waiting for the next send request (see send()).
   79	  private sendQueue: QueuedSend[] = [];
   80	  private sendTimer: ReturnType<typeof setTimeout> | null = null;
   81	  private sendInFlight = false;
   82	  private readonly sendBatchMs = 50;
   83	  private readonly maxSendBatch = 50;
   84	  // Liveness: a half-open socket (a phone app in the background, a network
   85	  // change, a NAT timeout) still says OPEN and delivers nothing until its close
   86	  // arrives minutes later, and what was sent meanwhile is lost. So while the
   87	  // page is visible, a socket that received nothing for livenessIdleMs is
   88	  // pinged; the server answers { pong }, and if nothing at all arrives within
   89	  // pongTimeoutMs the socket is closed and reconnected (onReconnect fires).
   90	  // A busy socket never pings. A socket only gets this check once its server
   91	  // has answered a ping (one is sent on connect): an older server never
   92	  // answers, and its sockets keep the plain keepalive below.
   93	  // Hidden pages, and servers that don't answer, ping only after
   94	  // idlePingAfterMs with nothing sent or received (just under API Gateway's
   95	  // 10-min idle close); a hidden page checks its socket when it is shown again.
   96	  private readonly livenessIdleMs = 45 * 1000;
   97	  private readonly pongTimeoutMs = 10 * 1000;
   98	  private readonly idlePingAfterMs = 8 * 60 * 1000;
   99	  private readonly heartbeatTickMs = 5 * 1000;
  100	  // Subscribe and unsubscribe are separate requests the server may run in
  101	  // either order. A listener that remounts (unsubscribe, then subscribe at
  102	  // once) could leave this socket off the channel while it still listens, and
  103	  // nothing would tell it. So an unsubscribe waits unsubscribeDelayMs and is
  104	  // dropped if a listener comes back, and every resubscribeEveryMs the socket
  105	  // repeats its subscribes, which puts it back on a channel it was dropped
  106	  // from for any reason. Presence channels are not repeated: each subscribe
  107	  // there re-sends the roster, which is billed.
  108	  private readonly unsubscribeDelayMs = 2 * 1000;
  109	  private readonly resubscribeEveryMs = 5 * 60 * 1000;
  110	  private lastResubscribe = 0;
  111	  private pendingUnsubscribes = new Map<string, ReturnType<typeof setTimeout>>();
  112	  private lastActivity = Date.now();
  113	  private lastReceived = 0;
  114	  private pongSeen = false;
  115	  private pingSentAt = 0;
  116	  private pingSeq = 0;
  117	  private lastTick = 0;
  118	  private closedByUser = false;
  119	  private hasConnectedOnce = false;
  120	  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  121	  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  122	  private async fetchToken(): Promise<{ token: string; wssEndpoint: string }> {
  123	    const res = await postRealtimeToken();
  124	    if ("error" in res) {
  125	      const err = new Error(res.error) as Error & { status?: number };
  126	      err.status = res.status;
  127	      throw err;
  128	    }
  129	    if (typeof res.userId === "string") this.userId = res.userId;
  130	    return { token: res.token, wssEndpoint: res.wssEndpoint };
  131	  }
  132	
  133	  // The userId _realtime/token minted this connection for (null before the
  134	  // first token). Shared state messages carry it as "from".
  135	  private userId: string | null = null;
  136	  getUserId(): string | null {
  137	    return this.userId;
  138	  }
  139	
  140	  /**
  141	   * Open the connection. Safe to call any time: it does nothing while
  142	   * connecting, connected or waiting to retry. After a sign-in, call it to
  143	   * connect at once instead of waiting out the signed-out retry.
  144	   */
  145	  async connect(): Promise<void> {
  146	    if (!this.closedByUser) {
  147	      if (this.status === "connecting" || this.status === "connected") return;
  148	      if (this.reconnectTimer && !this.authBlocked) return;
  149	    }
  150	    this.closedByUser = false;
  151	    if (typeof document !== "undefined") {
  152	      document.addEventListener("visibilitychange", this.onVisibility);
  153	    }
  154	    if (typeof window !== "undefined") {
  155	      window.addEventListener("online", this.onVisibility);
  156	    }
  157	    if (this.authBlocked) {
  158	      // Signed out last time: connect() may cut the slow retry short (a
  159	      // sign-in just happened), but never to less than authRetryFloorMs after
  160	      // the last attempt, so code calling connect() in a loop stays bounded.
  161	      const at = this.lastAttemptAt + this.authRetryFloorMs;
  162	      if (at > Date.now()) {
  163	        if (!this.reconnectTimer || this.reconnectAt > at) this.armReconnect(at - Date.now());
  164	        return;
  165	      }
  166	    }
  167	    await this.open();
  168	  }
  169	
  170	  private setStatus(s: RealtimeStatus) {
  171	    if (this.status === s) return;
  172	    this.status = s;
  173	    this.statusListeners.forEach((cb) => {
  174	      try { cb(s); } catch {}
  175	    });
  176	  }
  177	
  178	  // Detach a socket's handlers and close it, so its late onclose/onerror can
  179	  // never act on the client's current state (kill a new socket's heartbeat or
  180	  // schedule a second reconnect).
  181	  private dropSocket() {
  182	    if (!this.ws) return;
  183	    const old = this.ws;
  184	    this.ws = null;
  185	    try {
  186	      old.onopen = null;
  187	      old.onmessage = null;
  188	      old.onerror = null;
  189	      old.onclose = null;
  190	      old.close();
  191	    } catch {}
  192	  }
  193	
  194	  private async open(): Promise<void> {
  195	    if (this.closedByUser) return;
  196	    if (this.reconnectTimer) {
  197	      clearTimeout(this.reconnectTimer);
  198	      this.reconnectTimer = null;
  199	    }
  200	    const attempt = ++this.attempt;
  201	    this.lastAttemptAt = Date.now();
  202	    this.dropSocket();
  203	    this.refusals.clear();
  204	    this.setStatus("connecting");
  205	    let creds: { token: string; wssEndpoint: string };
  206	    try {
  207	      creds = await this.fetchToken();
  208	    } catch (error) {
  209	      if (attempt !== this.attempt || this.closedByUser) return;
  210	      // No live socket and the token fetch failed — reflect "disconnected" (not
  211	      // "connecting") so onVisibility's connecting-guard doesn't mistake this for
  212	      // a connect in flight.
  213	      const status = (error as { status?: number } | null)?.status;
  214	      this.setStatus("disconnected");
  215	      if (status === 401 || status === 403) {
  216	        this.authBlocked = true;
  217	        const wait = this.authDelay;
  218	        this.authDelay = Math.min(this.maxAuthDelay, this.authDelay * 2);
  219	        this.armReconnect(wait + Math.floor(wait * 0.3 * Math.random()));
  220	      } else {
  221	        this.scheduleReconnect();
  222	      }
  223	      return;
  224	    }
  225	    if (attempt !== this.attempt || this.closedByUser) return;
  226	    this.authBlocked = false;
  227	    this.authDelay = 30 * 1000;
  228	    // Connect directly to the realtime API endpoint (the token endpoint returns
  229	    // it). The token rides the query string, so this works cross-origin — no
  230	    // same-origin proxy needed.
  231	    const sep = creds.wssEndpoint.indexOf("?") === -1 ? "?" : "&";
  232	    let ws: WebSocket;
  233	    try {
  234	      ws = new WebSocket(creds.wssEndpoint + sep + "token=" + encodeURIComponent(creds.token));
  235	    } catch {
  236	      this.setStatus("disconnected");
  237	      this.scheduleReconnect();
  238	      return;
  239	    }
  240	    this.ws = ws;
  241	    ws.onopen = () => {
  242	      this.connectedAt = Date.now();
  243	      this.lastActivity = Date.now();
  244	      this.lastReceived = Date.now();
  245	      this.pongSeen = false;
  246	      this.pingSentAt = 0;
  247	      this.setStatus("connected");
  248	      // Re-subscribe every active channel (data + presence) on (re)connect. A
  249	      // presence re-subscribe also makes the server re-send a fresh roster
  250	      // snapshot, so useRealtimePresence resyncs automatically after a drop.
  251	      for (const channel of this.activeChannels()) {
  252	        this.sendRaw({ action: "subscribe", channel });
  253	      }
  254	      this.lastResubscribe = Date.now();
  255	      // Learn whether this server answers pings (see "Liveness").
  256	      this.sendPing();
  257	      this.startHeartbeat();
  258	      // Fire onReconnect only on a RE-connect, not the first connect — so a
  259	      // useRealtimeReconnect(refetch) handler doesn't double-fetch on mount.
  260	      if (this.hasConnectedOnce) {
  261	        this.reconnectListeners.forEach((cb) => {
  262	          try { cb(); } catch {}
  263	        });
  264	      }
  265	      this.hasConnectedOnce = true;
  266	    };
  267	    ws.onmessage = (ev) => {
  268	      this.lastActivity = Date.now();
  269	      this.lastReceived = Date.now();
  270	      this.pingSentAt = 0; // anything arriving shows the socket delivers
  271	      let parsed: any;
  272	      try {
  273	        parsed = JSON.parse(typeof ev.data === "string" ? ev.data : "");
  274	      } catch {
  275	        return;
  276	      }
  277	      if (!parsed || typeof parsed !== "object") return;
  278	      // The answer to a ping has no "channel" either.
  279	      if (parsed.pong !== undefined && parsed.channel === undefined) {
  280	        this.pongSeen = true;
  281	        return;
  282	      }
  283	      // A refused subscribe rides a top-level "subscription" field with no
  284	      // "channel", so it can never reach a channel's handlers.
  285	      if (parsed.subscription && parsed.channel === undefined) {
  286	        this.applySubscription(parsed.subscription);
  287	        return;
  288	      }
  289	      // Presence rides a top-level "presence" field (snapshot/join/leave/digest);
  290	      // app messages ride "data". Route them separately so an app payload can
  291	      // never be mistaken for a presence event (or vice-versa).
  292	      if (parsed.presence) {
  293	        this.applyPresence(parsed.channel, parsed.presence);
  294	        return;
  295	      }
  296	      const handlers = this.channels.get(parsed.channel);
  297	      if (handlers) {
  298	        handlers.forEach((h) => {
  299	          try { h(parsed.data); } catch {}
  300	        });
  301	      }
  302	    };
  303	    ws.onclose = () => {
  304	      if (this.ws !== ws) return;
  305	      this.ws = null;
  306	      this.socketGone();
  307	    };
  308	    ws.onerror = () => {
  309	      try { ws.close(); } catch {}
  310	    };
  311	  }
  312	
  313	  // After the current socket closed, or was dropped as dead: retry through the
  314	  // normal bounded backoff.
  315	  private socketGone() {
  316	    this.stopHeartbeat();
  317	    // Reset the backoff only for a connection that stayed up: one that opens
  318	    // and drops right away keeps backing off instead of reconnecting every
  319	    // half second.
  320	    if (this.connectedAt && Date.now() - this.connectedAt >= this.stableAfterMs) {
  321	      this.delay = 500;
  322	    }
  323	    this.connectedAt = 0;
  324	    if (!this.closedByUser) {
  325	      this.setStatus("disconnected");
  326	      this.scheduleReconnect();
  327	    }
  328	  }
  329	
  330	  private armReconnect(wait: number) {
  331	    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
  332	    this.reconnectAt = Date.now() + wait;
  333	    this.reconnectTimer = setTimeout(() => {
  334	      this.reconnectTimer = null;
  335	      this.open();
  336	    }, wait);
  337	  }
  338	
  339	  // One pending retry at most: a second failure while a retry is already
  340	  // waiting never stacks another timer.
  341	  private scheduleReconnect() {
  342	    if (this.closedByUser || this.reconnectTimer) return;
  343	    const jitter = Math.floor(this.delay * 0.3 * Math.random());
  344	    const wait = Math.min(this.maxDelay, this.delay) + jitter;
  345	    this.delay = Math.min(this.maxDelay, this.delay * 2);
  346	    this.armReconnect(wait);
  347	  }
  348	
  349	  // Background tabs throttle our keepalive + reconnect timers, so a hidden tab
  350	  // can idle-close and then sit disconnected. When it's foregrounded (or the
  351	  // network comes back), retry NOW instead of waiting for a throttled timer.
  352	  // Signed out is the exception: that waits for its slow retry or a connect().
  353	  // An open socket may have died while hidden or offline: check it now.
  354	  private onVisibility = () => {
  355	    if (this.closedByUser || this.authBlocked) return;
  356	    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
  357	    if (this.status === "connecting") return; // a connect is already in flight
  358	    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
  359	      const quiet = Date.now() - this.lastReceived >= this.pongTimeoutMs;
  360	      if (this.pongSeen && !this.pingSentAt && quiet) this.sendPing();
  361	      return;
  362	    }
  363	    if (Date.now() - this.lastAttemptAt < 2000) return; // flicking tabs
  364	    this.open();
  365	  };
  366	  private startHeartbeat() {
  367	    this.stopHeartbeat();
  368	    this.lastTick = Date.now();
  369	    this.heartbeatTimer = setInterval(() => this.heartbeat(), this.heartbeatTickMs);
  370	  }
  371	  private heartbeat() {
  372	    const now = Date.now();
  373	    // Timers that stalled (a frozen or throttled page) say nothing about the
  374	    // socket: forget the ping in flight instead of judging it.
  375	    const stalled = now - this.lastTick > 3 * this.heartbeatTickMs;
  376	    this.lastTick = now;
  377	    if (now - this.lastResubscribe >= this.resubscribeEveryMs) this.resubscribe(now);
  378	    if (this.pingSentAt) {
  379	      if (stalled) {
  380	        this.pingSentAt = 0;
  381	      } else if (now - this.pingSentAt < this.pongTimeoutMs) {
  382	        return;
  383	      } else if (this.pongSeen) {
  384	        // Nothing arrived since the ping: the socket stopped delivering.
  385	        console.warn("Floot Realtime: the connection stopped answering; reconnecting.");
  386	        this.dropSocket();
  387	        this.socketGone();
  388	        return;
  389	      } else {
  390	        this.pingSentAt = 0; // an older server: no answer expected
  391	      }
  392	    }
  393	    const visible = typeof document === "undefined" || document.visibilityState !== "hidden";
  394	    if (this.pongSeen && visible && now - this.lastReceived >= this.livenessIdleMs) {
  395	      this.sendPing();
  396	    } else if (now - this.lastActivity >= this.idlePingAfterMs) {
  397	      // Only ping if the connection has been idle long enough to risk API
  398	      // Gateway's 10-min timeout; active traffic keeps it alive for free.
  399	      this.sendPing();
  400	    }
  401	  }
  402	  private sendPing() {
  403	    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
  404	    this.sendRaw({ action: "ping", id: ++this.pingSeq });
  405	    this.pingSentAt = Date.now();
  406	    // A ping sent now (a page shown again after its timers froze) is judged
  407	    // from now: the next tick must not read the frozen stretch as stalled.
  408	    this.lastTick = this.pingSentAt;
  409	  }
  410	  private resubscribe(now: number) {
  411	    this.lastResubscribe = now;
  412	    for (const channel of this.activeChannels()) {
  413	      if (channel.startsWith("__presence") || this.refusals.has(channel)) continue;
  414	      this.sendRaw({ action: "subscribe", channel });
  415	    }
  416	  }
  417	  private unsubscribeLater(channel: string) {
  418	    const prev = this.pendingUnsubscribes.get(channel);
  419	    if (prev) clearTimeout(prev);
  420	    const timer = setTimeout(() => {
  421	      this.pendingUnsubscribes.delete(channel);
  422	      if (!this.isChannelActive(channel)) this.sendRaw({ action: "unsubscribe", channel });
  423	    }, this.unsubscribeDelayMs);
  424	    this.pendingUnsubscribes.set(channel, timer);
  425	  }
  426	  private stopHeartbeat() {
  427	    if (this.heartbeatTimer) {
  428	      clearInterval(this.heartbeatTimer);
  429	      this.heartbeatTimer = null;
  430	    }
  431	  }
  432	
  433	  private sendRaw(obj: unknown) {
  434	    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
  435	      try { this.ws.send(JSON.stringify(obj)); this.lastActivity = Date.now(); } catch {}
  436	    }
  437	  }
  438	
  439	  // A channel is "active" (subscribed on the socket) if it has EITHER data or
  440	  // presence handlers — so the subscribe/unsubscribe frame is sent once for both.
  441	  private isChannelActive(channel: string): boolean {
  442	    return this.channels.has(channel) || this.presenceChannels.has(channel);
  443	  }
  444	  private activeChannels(): Set<string> {
  445	    const active = new Set<string>();
  446	    for (const c of this.channels.keys()) active.add(c);
  447	    for (const c of this.presenceChannels.keys()) active.add(c);
  448	    return active;
  449	  }
  450	
  451	  // Shared subscribe/unsubscribe-frame refcounting for the data and presence
  452	  // handler maps. A channel stays subscribed on the socket while EITHER map has a
  453	  // handler for it (isChannelActive), so the subscribe/unsubscribe frame is sent
  454	  // exactly once across both — and the logic lives in ONE place.
  455	  private subscribeOn(
  456	    map: Map<string, Set<Handler>>,
  457	    channel: string,
  458	    handler: Handler,
  459	  ): () => void {
  460	    const wasActive = this.isChannelActive(channel);
  461	    let set = map.get(channel);
  462	    if (!set) {
  463	      set = new Set();
  464	      map.set(channel, set);
  465	    }
  466	    set.add(handler);
  467	    // A channel refused as not granted (or invalid) stays refused for this
  468	    // token: asking again only gets the same answer. The next socket fetches a
  469	    // new token and asks again.
  470	    const refusal = this.refusals.get(channel);
  471	    const refusedForToken = !!refusal && refusal.reason !== "limit_reached";
  472	    // A listener back within unsubscribeDelayMs: the unsubscribe is never sent.
  473	    // The subscribe still is (no unsubscribe can overtake it now), so a
  474	    // presence channel gets its roster again.
  475	    const pendingUnsubscribe = this.pendingUnsubscribes.get(channel);
  476	    if (pendingUnsubscribe) {
  477	      clearTimeout(pendingUnsubscribe);
  478	      this.pendingUnsubscribes.delete(channel);
  479	    }
  480	    if (!wasActive && !refusedForToken) this.sendRaw({ action: "subscribe", channel });
  481	    return () => {
  482	      const s = map.get(channel);
  483	      if (s) {
  484	        s.delete(handler);
  485	        if (s.size === 0) map.delete(channel);
  486	      }
  487	      if (!this.isChannelActive(channel)) {
  488	        // Over the limit is about the other channels: unsubscribing frees room.
  489	        if (this.refusals.get(channel)?.reason === "limit_reached") this.refusals.delete(channel);
  490	        if (!this.refusals.has(channel)) this.unsubscribeLater(channel);
  491	      }
  492	    };
  493	  }
  494	
  495	  private applySubscription(s: any) {
  496	    if (!s || typeof s !== "object" || s.status !== "refused") return;
  497	    if (typeof s.channel !== "string") return;
  498	    const refusal: SubscriptionRefusal = {
  499	      channel: s.channel,
  500	      reason: typeof s.reason === "string" ? s.reason : "unknown",
  501	    };
  502	    this.refusals.set(refusal.channel, refusal);
  503	    const hint =
  504	      refusal.reason === "not_granted"
  505	        ? " The _realtime/token endpoint does not grant this channel to this user."
  506	        : refusal.reason === "limit_reached"
  507	          ? " This connection already holds the most channels it may (256)."
  508	          : "";
  509	    console.warn(
  510	      'Floot Realtime: subscribe to "' + refusal.channel + '" was refused (' + refusal.reason + "). No messages will arrive on it." + hint,
  511	    );
  512	    this.refusalListeners.forEach((cb) => {
  513	      try { cb(refusal); } catch {}
  514	    });
  515	  }
  516	
  517	  /**
  518	   * Why the server refused this channel's subscribe on the current connection,
  519	   * or null if it did not (or has not answered). The server only answers
  520	   * refusals; an accepted subscribe gets no reply.
  521	   */
  522	  getSubscriptionRefusal(channel: string): SubscriptionRefusal | null {
  523	    return this.refusals.get(channel) ?? null;
  524	  }
  525	  /** Fires when the server refuses a subscribe, with the channel and reason. */
  526	  onSubscriptionRefused(cb: (r: SubscriptionRefusal) => void): () => void {
  527	    this.refusalListeners.add(cb);
  528	    return () => this.refusalListeners.delete(cb);
  529	  }
  530	
  531	  /** Subscribe to a channel's data messages. Returns an unsubscribe function. */
  532	  subscribe(channel: string, handler: Handler): () => void {
  533	    return this.subscribeOn(this.channels, channel, handler);
  534	  }
  535	
  536	  /**
  537	   * Watch a presence channel's roster. The handler gets the whole roster each
  538	   * time it changes, and right away if it is already known. Returns an
  539	   * unsubscribe function. Used by useRealtimePresence; shares the underlying
  540	   * channel subscription with any data subscribers on the same channel.
  541	   */
  542	  subscribePresence(
  543	    channel: string,
  544	    handler: (roster: PresenceRoster) => void,
  545	  ): () => void {
  546	    const unsub = this.subscribeOn(this.presenceChannels, channel, handler);
  547	    const current = this.getPresence(channel);
  548	    if (current) {
  549	      try { handler(current); } catch {}
  550	    }
  551	    return () => {
  552	      unsub();
  553	      if (!this.presenceChannels.has(channel)) {
  554	        this.rosters.delete(channel);
  555	        this.rosterCounts.delete(channel);
  556	      }
  557	    };
  558	  }
  559	
  560	  /** The last known roster of a presence channel, or null before its snapshot. */
  561	  getPresence(channel: string): PresenceRoster | null {
  562	    const members = this.rosters.get(channel);
  563	    if (!members) return null;
  564	    return {
  565	      members: Array.from(members),
  566	      count: this.rosterCounts.get(channel) ?? members.size,
  567	    };
  568	  }
  569	
  570	  // Server presence events: "snapshot" (the full roster, on every (re)subscribe),
  571	  // "join" / "leave" (live channels, one per change) and "digest" (batched
  572	  // channels: net joined/left + a fresh count, about every 30s when something
  573	  // changed; resync means "too many changes, fetch a snapshot").
  574	  private applyPresence(channel: string, p: any) {
  575	    if (!p || typeof p !== "object") return;
  576	    const isId = (x: unknown): x is string => typeof x === "string";
  577	    let roster = this.rosters.get(channel);
  578	    if (p.type === "snapshot" && Array.isArray(p.members)) {
  579	      roster = new Set(p.members.filter(isId));
  580	    } else if (!roster) {
  581	      return; // a change before the snapshot — the snapshot already includes it
  582	    } else if (p.type === "join" && isId(p.userId)) {
  583	      roster.add(p.userId);
  584	    } else if (p.type === "leave" && isId(p.userId)) {
  585	      roster.delete(p.userId);
  586	    } else if (p.type === "digest") {
  587	      if (p.resync) {
  588	        this.sendRaw({ action: "subscribe", channel }); // server re-sends a snapshot
  589	      } else {
  590	        for (const id of Array.isArray(p.joined) ? p.joined.filter(isId) : []) roster.add(id);
  591	        for (const id of Array.isArray(p.left) ? p.left.filter(isId) : []) roster.delete(id);
  592	      }
  593	    } else {
  594	      return;
  595	    }
  596	    this.rosters.set(channel, roster);
  597	    if (typeof p.count === "number") this.rosterCounts.set(channel, p.count);
  598	    else this.rosterCounts.delete(channel);
  599	    const current = this.getPresence(channel);
  600	    const handlers = this.presenceChannels.get(channel);
  601	    if (current && handlers) {
  602	      handlers.forEach((h) => {
  603	        try { h(current); } catch {}
  604	      });
  605	    }
  606	  }
  607	
  608	  /**
  609	   * Send a message up to the backend. In v1 this rides plain HTTP (your
  610	   * `_realtime/send` endpoint authorizes the end-user and publishes
  611	   * server-side); the WebSocket itself is receive-only from the browser.
  612	   *
  613	   * Messages are batched: everything sent within 50 ms, or while the previous
  614	   * send request is still in flight, goes up in ONE request (in order). The
  615	   * promise resolves when the request carrying this message has returned.
  616	   *
  617	   * coalesceKey makes a message "latest wins": a queued, not yet sent message
  618	   * with the same channel and key is replaced by this one (both promises
  619	   * resolve together). Use it for state that only matters in its newest form —
  620	   * a draft's text, a cursor, a slider — so fast typing costs a request per
  621	   * round trip, not per keystroke. For a typing indicator, use
  622	   * throttledSender() (useRealtimeThrottledSend) instead.
  623	   */
  624	  send(
  625	    channel: string,
  626	    data: unknown,
  627	    opts?: { coalesceKey?: string },
  628	  ): Promise<void> {
  629	    return new Promise<void>((resolve, reject) => {
  630	      const coalesceKey = opts?.coalesceKey;
  631	      if (coalesceKey !== undefined) {
  632	        const queued = this.sendQueue.find(
  633	          (m) => m.channel === channel && m.coalesceKey === coalesceKey,
  634	        );
  635	        if (queued) {
  636	          queued.data = data;
  637	          queued.waiters.push({ resolve, reject });
  638	          return;
  639	        }
  640	      }
  641	      this.sendQueue.push({ channel, data, coalesceKey, waiters: [{ resolve, reject }] });
  642	      this.scheduleSendFlush();
  643	    });
  644	  }
  645	
  646	  private scheduleSendFlush() {
  647	    if (this.sendInFlight) return; // the in-flight request flushes the queue when it returns
  648	    if (this.sendQueue.length >= this.maxSendBatch) {
  649	      if (this.sendTimer) clearTimeout(this.sendTimer);
  650	      this.sendTimer = null;
  651	      void this.flushSends();
  652	      return;
  653	    }
  654	    if (this.sendTimer) return;
  655	    this.sendTimer = setTimeout(() => {
  656	      this.sendTimer = null;
  657	      void this.flushSends();
  658	    }, this.sendBatchMs);
  659	  }
  660	
  661	  private async flushSends(): Promise<void> {
  662	    if (this.sendInFlight) return;
  663	    const batch = this.sendQueue.splice(0, this.maxSendBatch);
  664	    if (batch.length === 0) return;
  665	    this.sendInFlight = true;
  666	    try {
  667	      // A single message keeps the original { channel, data } body.
  668	      await postRealtimeSend(
  669	        batch.length === 1
  670	          ? { channel: batch[0].channel, data: batch[0].data }
  671	          : { messages: batch.map((m) => ({ channel: m.channel, data: m.data })) },
  672	      );
  673	      batch.forEach((m) => m.waiters.forEach((w) => w.resolve()));
  674	    } catch (e) {
  675	      batch.forEach((m) => m.waiters.forEach((w) => w.reject(e)));
  676	    } finally {
  677	      this.sendInFlight = false;
  678	      // What queued up during the request has already waited: send it now.
  679	      if (this.sendQueue.length > 0) void this.flushSends();
  680	    }
  681	  }
  682	
  683	  /**
  684	   * A send function for one channel that sends at most once per intervalMs:
  685	   * the first call goes out at once, later calls within the interval keep only
  686	   * the newest data, which goes out when the interval ends. Made for typing
  687	   * indicators and live previews, which fire on every input event:
  688	   *
  689	   *   const typing = client.throttledSender(channels.room(id), 2000);
  690	   *   <input onChange={() => typing.send({ type: "typing" })} />
  691	   *
  692	   * Receivers show "typing…" until ~3 s after the last message. cancel() drops
  693	   * a pending trailing send (e.g. on unmount, or when the message is sent).
  694	   */
  695	  throttledSender(
  696	    channel: string,
  697	    intervalMs: number = 1000,
  698	  ): { send: (data: unknown) => void; cancel: () => void } {
  699	    let lastSentAt = -Infinity;
  700	    let timer: ReturnType<typeof setTimeout> | null = null;
  701	    let pending: { data: unknown } | null = null;
  702	    const fire = (data: unknown) => {
  703	      lastSentAt = Date.now();
  704	      this.send(channel, data).catch(() => {});
  705	    };
  706	    return {
  707	      send: (data: unknown) => {
  708	        const wait = lastSentAt + intervalMs - Date.now();
  709	        if (wait <= 0 && !timer) {
  710	          fire(data);
  711	          return;
  712	        }
  713	        pending = { data };
  714	        if (!timer) {
  715	          timer = setTimeout(() => {
  716	            timer = null;
  717	            if (pending) {
  718	              const p = pending;
  719	              pending = null;
  720	              fire(p.data);
  721	            }
  722	          }, Math.max(0, wait));
  723	        }
  724	      },
  725	      cancel: () => {
  726	        pending = null;
  727	        if (timer) {
  728	          clearTimeout(timer);
  729	          timer = null;
  730	        }
  731	      },
  732	    };
  733	  }
  734	
  735	  /**
  736	   * Look up last-seen timestamps (unix seconds) for a BOUNDED set of userIds on a
  737	   * presence channel — the offline people you're rendering. Returns
  738	   * { userId: ts }; an absent userId means online now, or last seen a long time
  739	   * ago. Cache the result (e.g. a React Query with a long staleTime) — last-seen
  740	   * changes slowly, so don't refetch it on every render.
  741	   */
  742	  async lastSeen(channel: string, userIds: string[]): Promise<Record<string, number>> {
  743	    const res = await postRealtimeLastseen({ channel, userIds });
  744	    return "lastSeen" in res ? res.lastSeen : {};
  745	  }
  746	
  747	  onStatus(cb: (s: RealtimeStatus) => void): () => void {
  748	    this.statusListeners.add(cb);
  749	    return () => this.statusListeners.delete(cb);
  750	  }
  751	  /** Fires after every (re)connect — refetch state that may have changed. */
  752	  onReconnect(cb: () => void): () => void {
  753	    this.reconnectListeners.add(cb);
  754	    return () => this.reconnectListeners.delete(cb);
  755	  }
  756	  getStatus(): RealtimeStatus {
  757	    return this.status;
  758	  }
  759	  close() {
  760	    this.closedByUser = true;
  761	    this.attempt++; // a token fetch still in flight must not open a socket
  762	    if (this.reconnectTimer) {
  763	      clearTimeout(this.reconnectTimer);
  764	      this.reconnectTimer = null;
  765	    }
  766	    if (typeof document !== "undefined") {
  767	      document.removeEventListener("visibilitychange", this.onVisibility);
  768	    }
  769	    if (typeof window !== "undefined") {
  770	      window.removeEventListener("online", this.onVisibility);
  771	    }
  772	    this.stopHeartbeat();
  773	    this.pendingUnsubscribes.forEach((timer) => clearTimeout(timer));
  774	    this.pendingUnsubscribes.clear();
  775	    this.dropSocket();
  776	    this.connectedAt = 0;
  777	    this.setStatus("disconnected");
  778	  }
  779	}
  780	

