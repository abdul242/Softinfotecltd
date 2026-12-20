// SINGLE SOURCE OF TRUTH for realtime channel names. Import this on BOTH the
// publish side (backend) and the subscribe side (frontend/backend) so names can
// never drift
//
// Convention: "<topic>:<id>" (and ":<sub>" for sub-topics). Using this shape
// lets your _realtime/token grants use a segment wildcard like "room:*" to cover
// every room. Keep each channel aligned with its React Query key, e.g.
//   channels.room(id)   <->   queryKey ["room", id]
import { queryChannel } from "./realtimeLive";
   10	
   11	export const channels = {
   12	  // A live query's channel, derived from its React Query key (useLiveQuery
   13	  // subscribes to it; the backend's publishQuery / invalidateQuery publish to
   14	  // it). ["team-board", 3] -> "q:team-board:3". Grant "q:team-board:*" (or one
   15	  // id) in _realtime/token: the grant decides who receives the pushed data.
   16	  query: (queryKey: readonly unknown[]) => queryChannel(queryKey),
   17	  // Shared ephemeral state (useSharedState / usePeerStates): who is typing,
   18	  // who is ready, a cursor. Never saved; sent only when it changes.
   19	  state: (id: string | number) => "state:" + id,
   20	  room: (id: string | number) => "room:" + id,
   21	  user: (userId: string) => "user:" + userId,
   22	  // Presence channel — subscribers get a live roster (who's online). The reserved
   23	  // "__presence:" prefix is what opts the channel into presence tracking on the
   24	  // server; read it with useRealtimePresence(channels.presence(roomId)). Grant it
   25	  // in _realtime/token like any channel (e.g. "__presence:*" or "__presence:" + room).
   26	  // NOTE: a "__presence:" channel broadcasts its member roster (every subscriber's
   27	  // userId) to all its subscribers — only name a channel this way when you want
   28	  // that. Plain channels never expose who's connected.
   29	  presence: (id: string | number) => "__presence:" + id,
   30	  // Asymmetric presence — a large set of subjects watched by a few observers, where
   31	  // subjects receive NO presence traffic (unlike the symmetric __presence: above,
   32	  // where every subscriber gets the firehose). Paired by id:
   33	  //   presenceIn(id) — a subject announces "I'm present in <id>" (announce-only;
   34	  //                    receives nothing). Mount with useRealtimePresenceAnnounce.
   35	  //   presenceOf(id) — an observer watches who's present in <id> (snapshot + live
   36	  //                    join/leave; invisible to the roster). Read with
   37	  //                    useRealtimePresence(channels.presenceOf(id)).
   38	  // Grant presenceIn(...) to subjects and presenceOf(...) ONLY to observers in
   39	  // _realtime/token — never grant presenceOf to a subject (it would let them read the
   40	  // roster). Good fit: a support agent watching every customer online in a queue.
   41	  presenceIn: (id: string | number) => "__presence_in:" + id,
   42	  presenceOf: (id: string | number) => "__presence_of:" + id,
   43	  // Batched observer — the same roster as presenceOf(id), but after the snapshot
   44	  // the server sends at most one update about every 30 seconds (net joins/leaves +
   45	  // a fresh count), only when something changed. Use it when "good enough" is
   46	  // fine: an "N online" badge, online dots in a list. A presenceOf(id) grant in
   47	  // _realtime/token also covers presenceBatchOf(id). Read with
   48	  // useRealtimePresence / useRealtimePresenceCount(channels.presenceBatchOf(id)).
   49	  presenceBatchOf: (id: string | number) => "__presence_batch_of:" + id,
   50	  // Control channel for cancelling/steering a queueTask run (signal-only, no query):
   51	  taskControl: (jobId: string) => "task:" + jobId + ":control",
   52	  // Server -> client token/data stream for a queueTask run:
   53	  stream: (jobId: string) => "stream:" + jobId,
   54	};
   55