import type { Firestore, Unsubscribe } from 'firebase/firestore';

/** Where a player stands in the shared World, as the others see them. */
export interface WorldPose {
	x: number;
	z: number;
	yaw: number;
}

/**
 * Which shared World: a tournament's (its players meet there, `classes/{id}/presence`), or a server a
 * player opened in multiplayer (anyone with its link joins, `worlds/{id}/presence`).
 */
export interface WorldRoom {
	kind: 'tournament' | 'server';
	id: string;
}

/** A new server's id: long and random, since the link is the only key to it. */
export const newServerId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

export interface WorldPeer extends WorldPose {
	/** One per open World page: the same account in two tabs is two players. */
	id: string;
	uid: string;
	name: string;
	/** When this player was last heard from, by this page's clock. */
	heard: number;
}

/**
 * A player not heard from for this long has left without saying so (the connection dropped). A page that
 * closes says so at once; one that stands still says it is there once a minute.
 */
const GONE_AFTER = 150_000;
const STILL_HERE = 60_000;
/** Firestore takes about one write a second to one document; a walk is sent at most this often. */
const WRITE_GAP = 400;

/**
 * The shared World of a tournament: every page in it sends where its player stands, and hears the others.
 * Two ways at once: a BroadcastChannel between the tabs of this browser (it needs no server, so the World
 * can be tried on localhost in two tabs), and Firestore (`classes/{tournament}/presence/{id}`) between
 * people. Without the Firestore rule for presence, or signed out, only the tabs see each other.
 */
export class WorldPresence {
	readonly id = crypto.randomUUID();
	private readonly _peers = new Map<string, WorldPeer>();
	private readonly _channel: BroadcastChannel | null;
	private _unsubscribe: Unsubscribe | null = null;
	private _db: Firestore | null = null;
	private _remote = false;
	private _sweep: ReturnType<typeof setInterval>;
	private _disposed = false;
	/** The newest pose, the time of the last write, and the write waiting for its turn. */
	private _pose: WorldPose | null = null;
	private _wrote = 0;
	private _pending: ReturnType<typeof setTimeout> | null = null;

	constructor(
		private readonly _room: WorldRoom,
		private readonly _me: { uid: string; name: string },
		private readonly _onPeers: (peers: WorldPeer[]) => void,
		/** Told once whether the Firestore way works: false when the rules or the account refuse it. */
		private readonly _onRemote: (working: boolean) => void,
	) {
		this._channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`world-presence-${_room.kind}-${_room.id}`);
		if (this._channel) {
			this._channel.onmessage = (event: MessageEvent) => {
				const data = event.data as { type: 'pose'; peer: WorldPeer } | { type: 'leave'; id: string };
				if (data.type === 'leave') this._forget(data.id);
				else if (data.peer.id !== this.id) this._hear({ ...data.peer, heard: Date.now() });
			};
		}
		this._sweep = setInterval(() => {
			const now = Date.now();
			// standing still: a word now and then, so the others know this page is still open
			if (this._pose && now - this._wrote >= STILL_HERE) this.send(this._pose);
			let changed = false;
			for (const [id, peer] of this._peers) {
				if (now - peer.heard <= GONE_AFTER) continue;
				this._peers.delete(id);
				changed = true;
			}
			if (changed) this._emit();
		}, 3000);
	}

	/** Starts listening to the other people in the tournament's World, through Firestore. */
	async connect(db: Firestore | null): Promise<void> {
		if (!db || this._disposed) {
			this._onRemote(false);
			return;
		}
		this._db = db;
		const { collection, onSnapshot, query, Timestamp, where } = await import('firebase/firestore');
		if (this._disposed) return;
		this._unsubscribe = onSnapshot(
			// only the recent ones: a page that was killed leaves its document behind
			query(
				collection(db, this._place(), this._room.id, 'presence'),
				where('updatedAt', '>', Timestamp.fromMillis(Date.now() - GONE_AFTER)),
			),
			(snapshot) => {
				if (!this._remote) {
					this._remote = true;
					this._onRemote(true);
				}
				const now = Date.now();
				for (const change of snapshot.docChanges()) {
					const id = change.doc.id;
					if (id === this.id) continue;
					if (change.type === 'removed') {
						this._forget(id);
						continue;
					}
					const data = change.doc.data();
					const updated = (data['updatedAt'] as { toMillis?: () => number } | null)?.toMillis?.() ?? now;
					// a player whose last word is old has left without saying so
					if (now - updated > GONE_AFTER) continue;
					this._hear({ id, uid: String(data['uid']), name: String(data['name']), x: Number(data['x']), z: Number(data['z']), yaw: Number(data['yaw']), heard: now });
				}
			},
			(error) => {
				console.warn('The shared World works between tabs only: Firestore refused presence.', error);
				this._db = null;
				this._onRemote(false);
			},
		);
	}

	/**
	 * Tells the others where this player stands, as they move: the tabs at once, Firestore at once too
	 * unless it was written a moment ago; then the newest pose follows as soon as the gap allows, so the
	 * last step always lands. The others hear it through their onSnapshot.
	 */
	send(pose: WorldPose): void {
		if (this._disposed) return;
		this._pose = pose;
		const peer: WorldPeer = { id: this.id, ...this._me, ...pose, heard: Date.now() };
		this._channel?.postMessage({ type: 'pose', peer });
		if (!this._db || this._pending) return;
		const wait = this._wrote + WRITE_GAP - Date.now();
		if (wait <= 0) {
			void this._write();
			return;
		}
		this._pending = setTimeout(() => {
			this._pending = null;
			void this._write();
		}, wait);
	}

	private async _write(): Promise<void> {
		const pose = this._pose;
		if (!this._db || !pose || this._disposed) return;
		this._wrote = Date.now();
		try {
			const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');
			await setDoc(doc(this._db, this._place(), this._room.id, 'presence', this.id), {
				uid: this._me.uid,
				name: this._me.name.slice(0, 200),
				x: round(pose.x),
				z: round(pose.z),
				yaw: round(pose.yaw),
				updatedAt: serverTimestamp(),
			});
		} catch (error) {
			console.warn('Could not share the position in the World.', error);
			this._db = null;
			this._onRemote(false);
		}
	}

	/** Leaves the World: the others see this player go at once. */
	dispose(): void {
		if (this._disposed) return;
		this._disposed = true;
		clearInterval(this._sweep);
		if (this._pending) clearTimeout(this._pending);
		this._unsubscribe?.();
		this._channel?.postMessage({ type: 'leave', id: this.id });
		this._channel?.close();
		const db = this._db;
		if (db) {
			void import('firebase/firestore').then(({ deleteDoc, doc }) =>
				deleteDoc(doc(db, this._place(), this._room.id, 'presence', this.id)).catch(() => undefined),
			);
		}
	}

	/** The collection the room's presence lives under. */
	private _place(): 'classes' | 'worlds' {
		return this._room.kind === 'tournament' ? 'classes' : 'worlds';
	}

	private _hear(peer: WorldPeer): void {
		this._peers.set(peer.id, peer);
		this._emit();
	}

	private _forget(id: string): void {
		if (this._peers.delete(id)) this._emit();
	}

	private _emit(): void {
		this._onPeers([...this._peers.values()]);
	}
}

const round = (value: number) => Math.round(value * 100) / 100;
