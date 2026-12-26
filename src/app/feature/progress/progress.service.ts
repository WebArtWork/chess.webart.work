import { isPlatformBrowser } from '@angular/common';
import { computed, effect, inject, PLATFORM_ID, Service, signal, untracked } from '@angular/core';
import type { DocumentReference, Firestore } from 'firebase/firestore';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../firebase/firebase.service';
import { PROVISIONAL, rankOf, START_RATING } from './progress.const';
import { addPending, applyCompletion, loadPending, removePending } from './progress.queue';

const STORAGE_KEY = 'wawchess_progress';
/** Puzzle practice (then called the quiz) kept its own rating before there was one for every puzzle. */
const LEGACY_QUIZ_KEY = 'wawchess_quiz';

export interface Progress {
	/** Puzzle rating (Elo). */
	rating: number;
	/** Highest rating reached. */
	best: number;
	/** Rated puzzles played. */
	rated: number;
	/** Pawns earned in total; they decide the rank. */
	pawns: number;
}

export interface Completion {
	/**
	 * Earns once: a puzzle id, `daily-<date>`, `la-<id>` (Look Ahead) or `game-<id>`.
	 * Must not contain "/".
	 */
	key: string;
	/** Rated completions: the puzzle's rating and the score, 1 solved, 0 failed, or the share found. */
	rated?: { rating: number; score: number };
	pawns: number;
}

export interface Award {
	/** Rating change; null when not rated. */
	delta: number | null;
	pawns: number;
}

interface LocalProgress extends Progress {
	keys: string[];
}

interface Account {
	db: Firestore;
	uid: string;
	ref: DocumentReference;
}

/** How often one completion is sent before the next one gets its turn. */
const MAX_TRIES = 3;

const FRESH: Progress = { rating: START_RATING, best: START_RATING, rated: 0, pawns: 0 };

/**
 * The puzzle rating and pawns. Signed in, they live on the account (`users/{uid}/progress/current`,
 * one `users/{uid}/events/{key}` per completion; see firestore.rules) and follow the player to
 * every device. Each completion waits in a queue of that account in this browser until the server has
 * it, so nothing is lost without a network. Guests keep everything in this browser; a new account
 * starts from the guest's numbers.
 */
@Service()
export class ProgressService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	private readonly _auth = inject(AuthService);
	private readonly _firebase = inject(FirebaseService);

	readonly progress = signal<Progress>({ ...FRESH });
	/** True once the account's progress is loaded; false for guests. */
	readonly synced = signal(false);
	readonly rank = computed(() => rankOf(this.progress().pawns));
	readonly provisional = computed(() => this.progress().rated < PROVISIONAL);
	/** The user whose progress is on screen: set once it is loaded (or the load failed). `undefined` before the first load. */
	private readonly _loadedFor = signal<string | null | undefined>(undefined);
	/**
	 * True once the session is restored and the signed-in user's progress is loaded, so the app can show
	 * real numbers instead of the guest's. Always false on the server: the splash screen covers the page
	 * until the browser has the answer.
	 */
	readonly ready = computed(() => {
		const user = this._auth.user();
		return user !== undefined && this._loadedFor() === (user?.uid ?? null);
	});

	private _keys = new Set<string>();
	private _account: Account | null = null;
	/** The latest load; an older one that ends later changes nothing. */
	private _load = 0;
	/** Account writes, one after another. */
	private _writes = Promise.resolve();

	constructor() {
		this._useLocal(null);
		if (!this._isBrowser) return;
		// keeps a rating carried over from the old puzzle practice storage
		this._saveLocal();
		void this._auth.whenReady();
		effect(() => {
			const uid = this._auth.user()?.uid ?? null;
			untracked(() => void this._switch(uid));
		});
		window.addEventListener('online', () => {
			const uid = this._auth.user()?.uid;
			if (this._account) this._send(this._account);
			else if (uid) void this._switch(uid);
		});
	}

	/** Whether `key` has earned already. */
	has(key: string): boolean {
		return this._keys.has(key);
	}

	/** Records a completion and returns what it earned; null when `key` has earned before. */
	complete(completion: Completion): Award | null {
		if (this._keys.has(completion.key)) return null;
		this._keys.add(completion.key);
		const { after, event } = applyCompletion(this.progress(), completion);
		this.progress.set(after);

		const uid = this._auth.accountUid();
		if (uid) {
			addPending(uid, completion);
			// an account that is not loaded yet sends its queue once it is
			if (this._account?.uid === uid) this._send(this._account);
		} else {
			this._saveLocal();
		}
		return { delta: completion.rated ? event.delta : null, pawns: event.pawns };
	}

	private async _switch(uid: string | null) {
		const load = ++this._load;
		this._account = null;
		this.synced.set(false);
		this._useLocal(uid ?? this._auth.accountUid());
		try {
			if (!uid) return;
			// a completion on its way must be in what is read below
			await this._writes;
			const db = await this._firebase.firestore();
			if (!db) return;
			const { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } = await import('firebase/firestore');
			const ref = doc(db, 'users', uid, 'progress', 'current');
			let snap = await getDoc(ref);
			if (!snap.exists()) {
				// a new account starts from what was earned as a guest
				const { rating, best, rated, pawns } = this._loadLocal();
				await setDoc(ref, { rating, best, rated, pawns, lastEvent: '', updatedAt: serverTimestamp() });
				snap = await getDoc(ref);
			}
			const events = await getDocs(collection(db, 'users', uid, 'events'));
			if (load !== this._load || this._auth.user()?.uid !== uid) return;
			const data = snap.data() as Progress;
			this._keys = new Set(events.docs.map((event) => event.id));
			removePending(uid, this._keys);
			this._show(data, uid);
			this._account = { db, uid, ref };
			this.synced.set(true);
			this._send(this._account);
		} catch (error) {
			console.error('Could not load the account progress; using this browser instead.', error);
		} finally {
			// a newer sign-in or sign-out has its own load coming
			if (load === this._load && (this._auth.user()?.uid ?? null) === uid) this._loadedFor.set(uid);
		}
	}

	private _send(account: Account) {
		this._writes = this._writes.then(() => this._flush(account));
	}

	/** Sends the queue in order. What cannot be sent stays for the next completion, `online` or load. */
	private async _flush(account: Account) {
		const tries = new Map<string, number>();
		while (this._account === account && navigator.onLine) {
			const next = loadPending(account.uid).find(({ key }) => (tries.get(key) ?? 0) < MAX_TRIES);
			if (!next) return;
			try {
				const saved = await this._write(account, next);
				removePending(account.uid, new Set([next.key]));
				if (this._account === account) this._show(saved, account.uid);
			} catch (error) {
				console.error('Could not save progress to the account.', error);
				// the rules also refuse a write that crossed one from another device, so try again;
				// one they never accept must not hold up the rest
				const { code } = error as { code?: string };
				if (code !== 'permission-denied' && code !== 'invalid-argument') return;
				tries.set(next.key, (tries.get(next.key) ?? 0) + 1);
			}
		}
	}

	/** Adds one completion to what the account holds now, not to what this device last saw; returns the new totals. */
	private async _write({ db, uid, ref }: Account, completion: Completion): Promise<Progress> {
		const { doc, runTransaction, serverTimestamp } = await import('firebase/firestore');
		const eventRef = doc(db, 'users', uid, 'events', completion.key);
		return runTransaction(db, async (transaction) => {
			const current = await transaction.get(ref);
			if (!current.exists()) throw new Error('The account has no progress.');
			const before = current.data() as Progress;
			// earned already, on another device or by a write whose answer never came
			if ((await transaction.get(eventRef)).exists()) return before;
			const { after, event } = applyCompletion(before, completion);
			transaction.set(eventRef, { ...event, createdAt: serverTimestamp() });
			transaction.update(ref, { ...after, lastEvent: completion.key, updatedAt: serverTimestamp() });
			return after;
		});
	}

	/** Shows the totals of `base` with the queue of `uid` on top. */
	private _show({ rating, best, rated, pawns }: Progress, uid: string) {
		let progress: Progress = { rating, best, rated, pawns };
		for (const item of loadPending(uid)) {
			progress = applyCompletion(progress, item).after;
			this._keys.add(item.key);
		}
		this.progress.set(progress);
	}

	/** The guest's progress; for an account that is not loaded, only as a base for its queue. */
	private _useLocal(uid: string | null) {
		const { keys, ...progress } = this._loadLocal();
		this._keys = new Set(uid ? [] : keys);
		if (uid) this._show(progress, uid);
		else this.progress.set(progress);
	}

	private _saveLocal() {
		if (!this._isBrowser) return;
		const local: LocalProgress = { ...this.progress(), keys: [...this._keys] };
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
		} catch {
			/* storage unavailable */
		}
	}

	private _loadLocal(): LocalProgress {
		if (!this._isBrowser) return { ...FRESH, keys: [] };
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (raw) return { ...FRESH, keys: [], ...(JSON.parse(raw) as Partial<LocalProgress>) };
			const legacy = localStorage.getItem(LEGACY_QUIZ_KEY);
			if (legacy) {
				const old = JSON.parse(legacy) as { rating?: number; best?: number; played?: number; seen?: string[] };
				return {
					rating: old.rating ?? START_RATING,
					best: old.best ?? old.rating ?? START_RATING,
					rated: old.played ?? 0,
					pawns: 0,
					keys: old.seen ?? [],
				};
			}
		} catch {
			/* storage unavailable or unreadable */
		}
		return { ...FRESH, keys: [] };
	}
}
