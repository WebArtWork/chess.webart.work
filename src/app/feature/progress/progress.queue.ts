import { MAX_PAWNS, MIN_RATING, ratingChange } from './progress.const';
import type { Completion, Progress } from './progress.service';

/**
 * One queue per account, so what one user earned never reaches another. Every completion has its own item in the
 * storage: tabs open at the same time add and remove theirs without overwriting each other's.
 */
const pendingPrefix = (uid: string) => `wawchess_pending_${uid}_`;
/** Used while the browser storage is full or blocked. */
const memory = new Map<string, Waiting>();

interface Waiting {
	at: number;
	completion: Completion;
}

function storedKeys(uid: string): string[] {
	const prefix = pendingPrefix(uid);
	try {
		return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((key) => key.startsWith(prefix));
	} catch {
		return [];
	}
}

/** Completions the account has not confirmed yet, oldest first. */
export function loadPending(uid: string): Completion[] {
	const waiting = [...memory].filter(([key]) => key.startsWith(pendingPrefix(uid))).map(([, item]) => item);
	for (const key of storedKeys(uid)) {
		try {
			const item = JSON.parse(localStorage.getItem(key) ?? 'null') as Waiting | null;
			if (typeof item?.completion?.key === 'string') waiting.push(item);
		} catch {
			// damaged item
		}
	}
	return waiting.sort((a, b) => a.at - b.at).map((item) => item.completion);
}

export function addPending(uid: string, completion: Completion): void {
	const key = pendingPrefix(uid) + completion.key;
	const item: Waiting = { at: Date.now(), completion };
	try {
		localStorage.setItem(key, JSON.stringify(item));
	} catch {
		memory.set(key, item);
	}
}

/** Drops the completions whose keys the account already has. */
export function removePending(uid: string, saved: { has(key: string): boolean }): void {
	for (const { key } of loadPending(uid)) if (saved.has(key)) drop(pendingPrefix(uid) + key);
}

/** Forgets the queue, with the account. */
export function clearPending(uid: string): void {
	for (const key of [...storedKeys(uid), ...memory.keys()]) if (key.startsWith(pendingPrefix(uid))) drop(key);
}

function drop(key: string): void {
	memory.delete(key);
	try {
		localStorage.removeItem(key);
	} catch {
		// storage blocked
	}
}

/** What a completion changes for a player at `before`: the new totals and the event that explains them. */
export function applyCompletion(before: Progress, { rated, pawns }: Completion) {
	const earned = Math.max(0, Math.min(MAX_PAWNS, Math.round(pawns)));
	const delta = rated ? ratingChange(before.rating, before.rated, rated.rating, rated.score) : 0;
	const rating = Math.max(MIN_RATING, before.rating + delta);
	const after: Progress = {
		rating,
		best: Math.max(before.best, rating),
		rated: before.rated + (rated ? 1 : 0),
		pawns: before.pawns + earned,
	};
	const event = {
		delta,
		score: rated ? rated.score : null,
		puzzleRating: rated ? Math.round(rated.rating) : null,
		pawns: earned,
	};
	return { after, event };
}
