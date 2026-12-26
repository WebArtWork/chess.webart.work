import { MAX_PAWNS, MIN_RATING, ratingChange } from './progress.const';
import type { Completion, Progress } from './progress.service';

/** One queue per account, so what one user earned never reaches another. */
const pendingKey = (uid: string) => `wawchess_pending_${uid}`;
/** Used while the browser storage is full or blocked. */
const memory = new Map<string, Completion[]>();

/** Completions the account has not confirmed yet, oldest first. */
export function loadPending(uid: string): Completion[] {
	const unsaved = memory.get(uid);
	if (unsaved) return unsaved;
	try {
		const saved = JSON.parse(localStorage.getItem(pendingKey(uid)) ?? '[]');
		return Array.isArray(saved) ? saved.filter((item) => typeof item?.key === 'string') : [];
	} catch {
		return [];
	}
}

export function addPending(uid: string, completion: Completion): void {
	savePending(uid, [...loadPending(uid), completion]);
}

/** Drops the completions whose keys the account already has. */
export function removePending(uid: string, saved: { has(key: string): boolean }): void {
	savePending(
		uid,
		loadPending(uid).filter((item) => !saved.has(item.key)),
	);
}

/** Forgets the queue, with the account. */
export function clearPending(uid: string): void {
	savePending(uid, []);
}

function savePending(uid: string, items: Completion[]): void {
	try {
		if (items.length) localStorage.setItem(pendingKey(uid), JSON.stringify(items));
		else localStorage.removeItem(pendingKey(uid));
		memory.delete(uid);
	} catch {
		memory.set(uid, items);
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
