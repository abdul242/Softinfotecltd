import { VAPID_PUBLIC_KEY } from "./_publicConfigs";

export const SHOW_NOTIFICATIONS_WHILE_APP_OPEN = true;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
   10	}
   11	
   12	type NativePushSubscription =
   13	  | { fcmToken: string; platform: string }
   14	  | { apnsToken: string; platform: string };
   15	
   16	type NativeNotification = {
   17	  id?: string;
   18	  title?: string;
   19	  body?: string;
   20	  data?: Record<string, unknown>;
   21	};
   22	
   23	type NativePluginEvent = NativeNotification & {
   24	  token?: string;
   25	  value?: string;
   26	  error?: unknown;
   27	  actionId?: string;
   28	  inputValue?: string;
   29	  notification?: NativeNotification;
   30	};
   31	
   32	type NativeListenerHandle = { remove: () => Promise<void> | void };
   33	type NativeListenerResult = NativeListenerHandle | Promise<NativeListenerHandle>;
   34	
   35	function removeNativeListeners(handles: NativeListenerResult[]): void {
   36	  handles.forEach((handle) => {
   37	    Promise.resolve(handle)
   38	      .then((resolved) => {
   39	        if (resolved && typeof resolved.remove === "function") {
   40	          return resolved.remove();
   41	        }
   42	      })
   43	      .catch(() => {});
   44	  });
   45	}
   46	
   47	type CapacitorFirebaseMessaging = {
   48	  requestPermissions: () => Promise<{ receive: string }>;
   49	  getToken: () => Promise<{ token: string }>;
   50	  deleteToken?: () => Promise<void>;
   51	  removeAllDeliveredNotifications?: () => Promise<void>;
   52	  addListener: (
   53	    event: string,
   54	    cb: (data: NativePluginEvent) => void,
   55	  ) => NativeListenerResult;
   56	};
   57	
   58	function getFirebaseMessaging(): CapacitorFirebaseMessaging | null {
   59	  const cap = (globalThis as unknown as {
   60	    Capacitor?: {
   61	      isNativePlatform?: () => boolean;
   62	      Plugins?: { FirebaseMessaging?: CapacitorFirebaseMessaging };
   63	    };
   64	  }).Capacitor;
   65	  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
   66	  return (cap.Plugins && cap.Plugins.FirebaseMessaging) || null;
   67	}
   68	
   69	type CapacitorPushNotifications = {
   70	  requestPermissions: () => Promise<{ receive: string }>;
   71	  register: () => Promise<void>;
   72	  unregister?: () => Promise<void>;
   73	  removeAllDeliveredNotifications?: () => Promise<void>;
   74	  addListener: (
   75	    event: string,
   76	    cb: (data: NativePluginEvent) => void,
   77	  ) => NativeListenerResult;
   78	};
   79	
   80	function getPushNotifications(): CapacitorPushNotifications | null {
   81	  const cap = (globalThis as unknown as {
   82	    Capacitor?: {
   83	      isNativePlatform?: () => boolean;
   84	      Plugins?: { PushNotifications?: CapacitorPushNotifications };
   85	    };
   86	  }).Capacitor;
   87	  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
   88	  return (cap.Plugins && cap.Plugins.PushNotifications) || null;
   89	}
   90	
   91	function getNativePlatform(): string {
   92	  const cap = (globalThis as unknown as {
   93	    Capacitor?: { getPlatform?: () => string };
   94	  }).Capacitor;
   95	  return cap && cap.getPlatform ? cap.getPlatform() : "unknown";
   96	}
   97	
   98	function subscribeNative(
   99	  fm: CapacitorFirebaseMessaging,
  100	): Promise<NativePushSubscription | null> {
  101	  return new Promise((resolve) => {
  102	    let settled = false;
  103	    const handles: NativeListenerResult[] = [];
  104	    const finish = (value: NativePushSubscription | null) => {
  105	      if (settled) return;
  106	      settled = true;
  107	      removeNativeListeners(handles);
  108	      resolve(value);
  109	    };
  110	    const finishToken = (token: string | undefined) => {
  111	      if (token) finish({ fcmToken: token, platform: getNativePlatform() });
  112	    };
  113	    handles.push(
  114	      fm.addListener("tokenReceived", (data) => finishToken(data && data.token)),
  115	    );
  116	    const tryGetToken = (attempt: number) => {
  117	      fm.getToken()
  118	        .then((result) => finishToken(result && result.token))
  119	        .catch(() => {
  120	          if (attempt < 5 && !settled) {
  121	            setTimeout(() => tryGetToken(attempt + 1), 2000);
  122	          }
  123	        });
  124	    };
  125	    fm.requestPermissions()
  126	      .then((permission) => {
  127	        if (permission.receive !== "granted") {
  128	          finish(null);
  129	          return;
  130	        }
  131	        tryGetToken(0);
  132	      })
  133	      .catch(() => finish(null));
  134	    setTimeout(() => finish(null), 20000);
  135	  });
  136	}
  137	
  138	function subscribeNativeApns(
  139	  pn: CapacitorPushNotifications,
  140	): Promise<NativePushSubscription | null> {
  141	  return new Promise((resolve) => {
  142	    let settled = false;
  143	    let attempts = 0;
  144	    const handles: NativeListenerResult[] = [];
  145	    const finish = (value: NativePushSubscription | null) => {
  146	      if (settled) return;
  147	      settled = true;
  148	      removeNativeListeners(handles);
  149	      resolve(value);
  150	    };
  151	    handles.push(
  152	      pn.addListener("registration", (data) => {
  153	        if (data && data.value) {
  154	          finish({ apnsToken: data.value, platform: getNativePlatform() });
  155	        }
  156	      }),
  157	    );
  158	    handles.push(
  159	      pn.addListener("registrationError", () => {
  160	        if (settled) return;
  161	        attempts += 1;
  162	        if (attempts < 5) {
  163	          setTimeout(() => {
  164	            pn.register().catch(() => finish(null));
  165	          }, 2000);
  166	        } else {
  167	          finish(null);
  168	        }
  169	      }),
  170	    );
  171	    pn.requestPermissions()
  172	      .then((permission) => {
  173	        if (permission.receive !== "granted") {
  174	          finish(null);
  175	          return;
  176	        }
  177	        return pn.register().catch(() => finish(null));
  178	      })
  179	      .catch(() => finish(null));
  180	    setTimeout(() => finish(null), 20000);
  181	  });
  182	}
  183	
  184	export async function subscribeToPush(): Promise<
  185	  PushSubscriptionJSON | NativePushSubscription | null
  186	> {
  187	  const firebaseMessaging = getFirebaseMessaging();
  188	  if (firebaseMessaging) {
  189	    return subscribeNative(firebaseMessaging);
  190	  }
  191	  const pushNotifications = getPushNotifications();
  192	  if (pushNotifications) {
  193	    return subscribeNativeApns(pushNotifications);
  194	  }
  195	  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  196	  const registration = await navigator.serviceWorker.register("/floot-push-sw.js", {
  197	    scope: "/floot-push-sdk/",
  198	  });
  199	  if ((await Notification.requestPermission()) !== "granted") return null;
  200	  const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  201	  let subscription = await registration.pushManager.getSubscription();
  202	  if (subscription) {
  203	    const existingKey = subscription.options?.applicationServerKey;
  204	    const sameKey =
  205	      !!existingKey &&
  206	      new Uint8Array(existingKey).toString() === applicationServerKey.toString();
  207	    if (!sameKey) {
  208	      await subscription.unsubscribe();
  209	      subscription = null;
  210	    }
  211	  }
  212	  if (!subscription) {
  213	    subscription = await registration.pushManager.subscribe({
  214	      userVisibleOnly: true,
  215	      applicationServerKey,
  216	    });
  217	  }
  218	  return subscription.toJSON();
  219	}
  220	
  221	const pushStateHandlers = new Set<(enabled: boolean) => void>();
  222	
  223	function emitPushState(enabled: boolean): void {
  224	  pushStateHandlers.forEach((handler) => handler(enabled));
  225	}
  226	
  227	export function onPushEnabledChange(
  228	  handler: (enabled: boolean) => void,
  229	): () => void {
  230	  pushStateHandlers.add(handler);
  231	  return () => {
  232	    pushStateHandlers.delete(handler);
  233	  };
  234	}
  235	
  236	const PUSH_OPT_IN_KEY = "floot-push-opt-in";
  237	const PUSH_IDENTITY_KEY = "floot-push-identity";
  238	
  239	function readPushLocal(key: string): string | null {
  240	  try {
  241	    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  242	  } catch {
  243	    return null;
  244	  }
  245	}
  246	
  247	function writePushLocal(key: string, value: string | null): void {
  248	  try {
  249	    if (typeof localStorage === "undefined") return;
  250	    if (value === null) localStorage.removeItem(key);
  251	    else localStorage.setItem(key, value);
  252	  } catch {
  253	    return;
  254	  }
  255	}
  256	
  257	function subscriptionIdentity(
  258	  sub: PushSubscriptionJSON | NativePushSubscription,
  259	): string | null {
  260	  return (
  261	    (sub as PushSubscriptionJSON).endpoint ||
  262	    (sub as { fcmToken?: string }).fcmToken ||
  263	    (sub as { apnsToken?: string }).apnsToken ||
  264	    null
  265	  );
  266	}
  267	
  268	function isPushOptedIn(): boolean {
  269	  return readPushLocal(PUSH_OPT_IN_KEY) === "1";
  270	}
  271	
  272	export async function enablePush(): Promise<void> {
  273	  const subscription = await subscribeToPush();
  274	  if (!subscription) return;
  275	
  276	  const identity = subscriptionIdentity(subscription);
  277	  const previousIdentity = readPushLocal(PUSH_IDENTITY_KEY);
  278	  if (previousIdentity && previousIdentity !== identity) {
  279	    // The subscription rotated — DELETE the OLD one (previousIdentity) from your
  280	    // server so pushes stop failing against the dead endpoint.
  281	    await fetch("/_api/push-subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unsubscribe", identity: previousIdentity }) }).then(async response => { if (!response.ok) throw new Error(await response.text()); });
  282	  }
  283	
  284	  // Save the new subscription to your server, keyed by its identity.
  285	  if (!identity) throw new Error("The push provider returned no subscription identity.");
  286	  await fetch("/_api/push-subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "subscribe", identity, subscription }) }).then(async response => { if (!response.ok) throw new Error(await response.text()); });
  287	
  288	  writePushLocal(PUSH_IDENTITY_KEY, identity);
  289	  writePushLocal(PUSH_OPT_IN_KEY, "1");
  290	  emitPushState(true);
  291	}
  292	
  293	export async function unsubscribeFromPush(): Promise<boolean> {
  294	  const firebaseMessaging = getFirebaseMessaging();
  295	  if (firebaseMessaging) {
  296	    if (firebaseMessaging.deleteToken) {
  297	      await firebaseMessaging.deleteToken().catch(() => {});
  298	    }
  299	    return true;
  300	  }
  301	  const pushNotifications = getPushNotifications();
  302	  if (pushNotifications) {
  303	    if (pushNotifications.unregister) {
  304	      await pushNotifications.unregister().catch(() => {});
  305	    }
  306	    return true;
  307	  }
  308	  const registration = await navigator.serviceWorker.getRegistration("/floot-push-sdk/");
  309	  const subscription = await registration?.pushManager.getSubscription();
  310	  if (!subscription) return false;
  311	  return subscription.unsubscribe();
  312	}
  313	
  314	export async function disablePush(): Promise<void> {
  315	  await unsubscribeFromPush();
  316	
  317	  // Delete your stored subscription(s) from your server.
  318	  const identity = readPushLocal(PUSH_IDENTITY_KEY);
  319	  if (identity) await fetch("/_api/push-subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unsubscribe", identity }) }).catch(() => {});
  320	
  321	  writePushLocal(PUSH_OPT_IN_KEY, null);
  322	  writePushLocal(PUSH_IDENTITY_KEY, null);
  323	  emitPushState(false);
  324	}
  325	
  326	// Sets the app-icon badge on THIS device to the user's total unread count
  327	// (0 clears it). Call it when the app opens or resumes and after marking
  328	// things read. The user's OTHER devices are brought in line by the server: a
  329	// badge sync, sendPushNotifications(subs, { badgeCount }) with no title.
  330	// - Web (installed PWA): sets the number directly.
  331	// - Native: there is no local badge API. At 0 the delivered notifications are
  332	//   cleared, which removes the Android dot; the iOS number is set by the
  333	//   server's badge sync, so include this device's subscription in it.
  334	export async function setBadgeCount(count: number): Promise<void> {
  335	  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  336	  const native = getFirebaseMessaging() ?? getPushNotifications();
  337	  if (native) {
  338	    if (total === 0 && native.removeAllDeliveredNotifications) {
  339	      await native.removeAllDeliveredNotifications().catch(() => {});
  340	    }
  341	    return;
  342	  }
  343	  try {
  344	    const nav = navigator as Navigator & {
  345	      setAppBadge?: (n?: number) => Promise<void>;
  346	      clearAppBadge?: () => Promise<void>;
  347	    };
  348	    if (total > 0 && nav.setAppBadge) await nav.setAppBadge(total);
  349	    else if (total === 0 && nav.clearAppBadge) await nav.clearAppBadge();
  350	  } catch {
  351	    return;
  352	  }
  353	}
  354	
  355	// This device's push identity: the key its subscription is stored under (the
  356	// web endpoint, or the native token), or null when push is off here. Send it
  357	// with every request that changes the unread count, and pass it to the
  358	// server's badge sync as fromDevice: this device sets its own badge
  359	// (setBadgeCount), so it is not sent the web notice.
  360	export async function getPushIdentity(): Promise<string | null> {
  361	  if (getFirebaseMessaging() ?? getPushNotifications()) {
  362	    return readPushLocal(PUSH_IDENTITY_KEY);
  363	  }
  364	  try {
  365	    if (!("serviceWorker" in navigator)) return null;
  366	    const registration = await navigator.serviceWorker.getRegistration("/floot-push-sdk/");
  367	    const subscription = await registration?.pushManager.getSubscription();
  368	    return subscription ? subscription.endpoint : null;
  369	  } catch {
  370	    return null;
  371	  }
  372	}
  373	
  374	export type PushMessagePayload = {
  375	  title?: string;
  376	  body?: string;
  377	  url?: string;
  378	  icon?: string;
  379	  tag?: string;
  380	  data?: Record<string, unknown>;
  381	  showWhenFocused?: boolean;
  382	  badgeCount?: number;
  383	  actions?: {
  384	    action: string;
  385	    title: string;
  386	    type?: "button" | "text";
  387	    placeholder?: string;
  388	    icon?: string;
  389	    url?: string;
  390	  }[];
  391	};
  392	
  393	const pushMessageHandlers = new Set<(payload: PushMessagePayload) => void>();
  394	
  395	function dispatchPushMessage(payload: PushMessagePayload): void {
  396	  pushMessageHandlers.forEach((handler) => {
  397	    try {
  398	      handler(payload);
  399	    } catch {}
  400	  });
  401	}
  402	
  403	function parseFlootData(data: Record<string, unknown>): Record<string, unknown> {
  404	  if (typeof data.floot !== "string") return {};
  405	  try {
  406	    return JSON.parse(data.floot) as Record<string, unknown>;
  407	  } catch {
  408	    return {};
  409	  }
  410	}
  411	
  412	function nativeNotificationToPayload(
  413	  notification: NativeNotification,
  414	): PushMessagePayload {
  415	  const data = notification.data ?? {};
  416	  const payload: PushMessagePayload = { data: parseFlootData(data) };
  417	  if (typeof notification.title === "string") payload.title = notification.title;
  418	  if (typeof notification.body === "string") payload.body = notification.body;
  419	  if (typeof data.url === "string") payload.url = data.url;
  420	  return payload;
  421	}
  422	
  423	// A badge sync (sendPushNotifications with a badgeCount and no title) only
  424	// moves the app-icon badge. It is not a message, so it never reaches
  425	// onPushMessage handlers.
  426	function isNativeBadgeSync(notification: NativeNotification): boolean {
  427	  return !!notification.data && notification.data.flootBadgeSync === "1";
  428	}
  429	
  430	function handleNativeNotificationReceived(event: NativePluginEvent): void {
  431	  const notification = (event && (event.notification || event)) || {};
  432	  if (isNativeBadgeSync(notification)) return;
  433	  dispatchPushMessage(nativeNotificationToPayload(notification));
  434	}
  435	
  436	let pushMessageConsumptionReady = false;
  437	function setupPushMessageConsumption(): void {
  438	  if (pushMessageConsumptionReady) return;
  439	  pushMessageConsumptionReady = true;
  440	  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  441	    navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
  442	      const data = event.data;
  443	      if (data && data.type === "floot-push") {
  444	        if (data.payload && data.payload.badgeSync === true) return;
  445	        dispatchPushMessage((data.payload ?? {}) as PushMessagePayload);
  446	      }
  447	    });
  448	  }
  449	  const firebaseMessaging = getFirebaseMessaging();
  450	  if (firebaseMessaging) {
  451	    firebaseMessaging.addListener(
  452	      "notificationReceived",
  453	      handleNativeNotificationReceived,
  454	    );
  455	  }
  456	  const pushNotifications = getPushNotifications();
  457	  if (pushNotifications) {
  458	    pushNotifications.addListener(
  459	      "pushNotificationReceived",
  460	      handleNativeNotificationReceived,
  461	    );
  462	  }
  463	}
  464	
  465	// Fires whenever a push arrives while at least one app window is open. Use it to
  466	// present the notification in-app (toast, badge, live refresh) instead of / on
  467	// top of the OS banner. `showWhenFocused: false` on the sent payload asks the
  468	// service worker to skip the OS banner while the app is focused — BEST-EFFORT
  469	// ONLY: current Apple OSes (iOS/macOS 18.4+) can render the banner at the
  470	// system level without running the service worker, so there the flag cannot
  471	// suppress it and this handler may not fire for that push. The reliable
  472	// "don't alert me for what I'm already reading" behavior is to not SEND the
  473	// push to actively-reading recipients (server-side presence + deferred
  474	// read re-check — see the push skill).
  475	// Returns a cleanup function that removes the listener.
  476	export function onPushMessage(
  477	  handler: (payload: PushMessagePayload) => void,
  478	): () => void {
  479	  setupPushMessageConsumption();
  480	  pushMessageHandlers.add(handler);
  481	  return () => {
  482	    pushMessageHandlers.delete(handler);
  483	  };
  484	}
  485	
  486	export type NotificationClickEvent = {
  487	  // The clicked action button's id, or "" when the notification body was clicked.
  488	  action: string;
  489	  // The resolved target url (action url, or the payload's url), or null if none.
  490	  url: string | null;
  491	  // The payload's `data` object.
  492	  data: Record<string, unknown>;
  493	  // What the user typed, for an action of type "text" (a reply box): the
  494	  // desktop app, and browsers that hand it over. Absent otherwise.
  495	  reply?: string;
  496	};
  497	
  498	// Notification-click delivery (managed by Floot — do not edit). A tap can arrive
  499	// when no page is alive: on mobile the "closed" PWA is killed, and the relaunch
  500	// starts at start_url, not the notification url. The service worker persists
  501	// every click to IndexedDB; the page drains it here on load / resume and routes
  502	// it through the same handlers, so clicks survive a cold start.
  503	const PENDING_CLICK_DB = "floot-push";
  504	const PENDING_CLICK_STORE = "clicks";
  505	const PENDING_CLICK_TTL_MS = 2 * 60 * 1000;
  506	
  507	type PendingClick = {
  508	  id: string;
  509	  ts: number;
  510	  action: string;
  511	  url: string | null;
  512	  data: Record<string, unknown>;
  513	  reply?: string;
  514	};
  515	
  516	function withReply(
  517	  click: NotificationClickEvent,
  518	  reply: unknown,
  519	): NotificationClickEvent {
  520	  if (typeof reply === "string") click.reply = reply;
  521	  return click;
  522	}
  523	
  524	function openPushDb(): Promise<IDBDatabase | null> {
  525	  return new Promise((resolve) => {
  526	    try {
  527	      if (typeof indexedDB === "undefined") return resolve(null);
  528	      const req = indexedDB.open(PENDING_CLICK_DB, 1);
  529	      req.onupgradeneeded = () => {
  530	        try {
  531	          req.result.createObjectStore(PENDING_CLICK_STORE, { keyPath: "id" });
  532	        } catch {
  533	          /* store may already exist */
  534	        }
  535	      };
  536	      req.onsuccess = () => resolve(req.result);
  537	      req.onerror = () => resolve(null);
  538	    } catch {
  539	      resolve(null);
  540	    }
  541	  });
  542	}
  543	
  544	// Read AND clear all pending clicks in one transaction, so a click is delivered
  545	// exactly once even if several triggers (SW poke, visibilitychange, pageshow) or
  546	// tabs race to drain it — IndexedDB serializes readwrite transactions per store.
  547	function drainPendingClicks(): Promise<PendingClick[]> {
  548	  return openPushDb().then((db) => {
  549	    if (!db) return [];
  550	    return new Promise<PendingClick[]>((resolve) => {
  551	      let out: PendingClick[] = [];
  552	      try {
  553	        const tx = db.transaction(PENDING_CLICK_STORE, "readwrite");
  554	        const store = tx.objectStore(PENDING_CLICK_STORE);
  555	        const getAll = store.getAll();
  556	        getAll.onsuccess = () => {
  557	          out = (getAll.result as PendingClick[]) || [];
  558	          store.clear();
  559	        };
  560	        tx.oncomplete = () => resolve(out);
  561	        tx.onerror = () => resolve([]);
  562	        tx.onabort = () => resolve([]);
  563	      } catch {
  564	        resolve([]);
  565	      }
  566	    });
  567	  });
  568	}
  569	
  570	const clickHandlers = new Set<(event: NotificationClickEvent) => void>();
  571	
  572	// Native (FCM) tap delivery: the plugin retains the launching tap until a
  573	// listener consumes it, so an in-memory queue is enough for cold starts.
  574	const pendingNativeClicks: NotificationClickEvent[] = [];
  575	
  576	function handleNativeNotificationClick(event: {
  577	  actionId?: string;
  578	  inputValue?: string;
  579	  notification?: { data?: Record<string, unknown> };
  580	}): void {
  581	  const data = event.notification?.data ?? {};
  582	  const click: NotificationClickEvent = withReply(
  583	    {
  584	      action: !event.actionId || event.actionId === "tap" ? "" : event.actionId,
  585	      url: typeof data.url === "string" ? data.url : null,
  586	      data: parseFlootData(data),
  587	    },
  588	    event.inputValue,
  589	  );
  590	  if (clickHandlers.size > 0) {
  591	    dispatchClick(click);
  592	  } else {
  593	    pendingNativeClicks.push(click);
  594	  }
  595	  if (click.url) {
  596	    window.location.assign(click.url);
  597	  }
  598	}
  599	
  600	function dispatchClick(event: NotificationClickEvent): void {
  601	  clickHandlers.forEach((handler) => {
  602	    try {
  603	      handler(event);
  604	    } catch {
  605	      /* one throwing handler must not drop the others */
  606	    }
  607	  });
  608	}
  609	
  610	async function consumePendingClicks(): Promise<void> {
  611	  // Nothing registered yet (e.g. this fired at cold start before the app mounted
  612	  // its handler) — leave the clicks in the store; registering a handler drains them.
  613	  if (clickHandlers.size === 0) return;
  614	  const now = Date.now();
  615	  const entries = await drainPendingClicks();
  616	  for (const entry of entries) {
  617	    // Skip stale clicks so a resume long after the tap doesn't yank the user around.
  618	    if (typeof entry.ts === "number" && now - entry.ts > PENDING_CLICK_TTL_MS) {
  619	      continue;
  620	    }
  621	    dispatchClick(
  622	      withReply(
  623	        {
  624	          action: entry.action || "",
  625	          url: entry.url ?? null,
  626	          data: (entry.data ?? {}) as Record<string, unknown>,
  627	        },
  628	        entry.reply,
  629	      ),
  630	    );
  631	  }
  632	}
  633	
  634	let clickConsumptionReady = false;
  635	function setupClickConsumption(): void {
  636	  if (clickConsumptionReady) return;
  637	  clickConsumptionReady = true;
  638	  const firebaseMessaging = getFirebaseMessaging();
  639	  if (firebaseMessaging) {
  640	    firebaseMessaging.addListener(
  641	      "notificationActionPerformed",
  642	      handleNativeNotificationClick,
  643	    );
  644	  }
  645	  const pushNotifications = getPushNotifications();
  646	  if (pushNotifications) {
  647	    pushNotifications.addListener(
  648	      "pushNotificationActionPerformed",
  649	      handleNativeNotificationClick,
  650	    );
  651	  }
  652	  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  653	    navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
  654	      const data = event.data;
  655	      if (!data || data.type !== "floot-notificationclick") return;
  656	      // A poke from the current SW carries an id and has already persisted the
  657	      // click to IndexedDB — drain from there so the id keeps delivery exact.
  658	      // A poke from an OLDER SW (pre-persistence) has no id and wrote nothing to
  659	      // IndexedDB, so route its inline payload directly as a fallback.
  660	      if (typeof data.id === "string") {
  661	        void consumePendingClicks();
  662	      } else {
  663	        dispatchClick(
  664	          withReply(
  665	            {
  666	              action: data.action ?? "",
  667	              url: data.url ?? null,
  668	              data: (data.data ?? {}) as Record<string, unknown>,
  669	            },
  670	            data.reply,
  671	          ),
  672	        );
  673	      }
  674	    });
  675	  }
  676	  if (typeof document !== "undefined") {
  677	    document.addEventListener("visibilitychange", () => {
  678	      if (document.visibilityState === "visible") void consumePendingClicks();
  679	    });
  680	  }
  681	  if (typeof window !== "undefined") {
  682	    window.addEventListener("pageshow", () => void consumePendingClicks());
  683	  }
  684	}
  685	
  686	// Fires when the user clicks the notification (or an action button: event.action
  687	// is its id, event.reply what was typed into a "text" one). Works
  688	// whether the app was already open (delivered live) or was closed and relaunched
  689	// by the tap (the click is replayed from IndexedDB once your handler is
  690	// registered), so routing survives a cold start. Route in-app here (e.g.
  691	// router.push); if you route here, omit url on the sent payload so the service
  692	// worker doesn't also navigate. Returns a cleanup function.
  693	export function onNotificationClick(
  694	  handler: (event: NotificationClickEvent) => void,
  695	): () => void {
  696	  setupClickConsumption();
  697	  clickHandlers.add(handler);
  698	  // Drain anything the SW persisted before this handler existed (cold start).
  699	  void consumePendingClicks();
  700	  while (pendingNativeClicks.length > 0) {
  701	    const pending = pendingNativeClicks.shift();
  702	    if (pending) {
  703	      dispatchClick(pending);
  704	    }
  705	  }
  706	  return () => {
  707	    clickHandlers.delete(handler);
  708	  };
  709	}
  710	
  711	export function listenToPush(): () => void {
  712	  // 1. A push arrived while the app is open.
  713	  const offMessage = onPushMessage((payload) => {
  714	    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("sit:push", { detail: payload }));
  715	  });
  716	
  717	  // 2. The user clicked a notification while the app is open.
  718	  const offClick = onNotificationClick((event) => {
  719	    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("sit:push-click", { detail: event }));
  720	  });
  721	
  722	  return () => {
  723	    offMessage();
  724	    offClick();
  725	  };
  726	}
  727	
  728	async function resyncPush(): Promise<void> {
  729	  if (!isPushOptedIn()) return;
  730	  if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
  731	    return;
  732	  }
  733	  await enablePush();
  734	}
  735	
  736	(
  737	  globalThis as unknown as {
  738	    onPushSubscriptionChange?: (
  739	      handler: (subscribed: boolean) => void,
  740	    ) => () => void;
  741	  }
  742	).onPushSubscriptionChange?.((subscribed) => {
  743	  if (!subscribed) void disablePush();
  744	});
  745	
  746	let pushResyncTimer: ReturnType<typeof setTimeout> | undefined;
  747	if (typeof document !== "undefined") {
  748	  document.addEventListener("visibilitychange", () => {
  749	    if (document.visibilityState !== "visible") return;
  750	    clearTimeout(pushResyncTimer);
  751	    pushResyncTimer = setTimeout(() => void resyncPush(), 2000);
  752	  });
  753	}
  754	
  755	void resyncPush();
  756	

