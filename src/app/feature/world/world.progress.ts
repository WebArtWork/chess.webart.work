/**
 * Progress through the World's rooms, kept in this browser: a room is done when its lesson has been
 * read to the last page of the parchment and enough of its puzzles are solved at its table. The rank
 * rises with every puzzle solved anywhere in the temple.
 */

/** Puzzles to solve in a room for its puzzle half to count as done. */
export const ROOM_PUZZLES = 5;

const KEY = 'world-progress';

export interface RoomProgress {
	read: boolean;
	solved: number;
}

export interface WorldProgress {
	rooms: Record<string, RoomProgress>;
	/** Every puzzle solved in the temple, for the rank. */
	solved: number;
	/** The reward for the whole temple has been given (once). */
	rewarded?: boolean;
	/** The highest rank level already paid for in coins; the first rank, Visitor, is free. */
	rankPaid?: number;
}

/** Coins for completing the whole temple: every lesson read and every room's puzzles solved. */
export const TEMPLE_REWARD = 100;
/** Coins for every new rank level reached in the temple. */
export const RANK_REWARD = 50;

/** The ranks, by puzzles solved; each name is an English i18n key. */
export const RANKS = [
	{ solved: 0, name: 'Visitor' },
	{ solved: 5, name: 'Novice' },
	{ solved: 15, name: 'Pupil' },
	{ solved: 30, name: 'Apprentice' },
	{ solved: 50, name: 'Scholar' },
	{ solved: 80, name: 'Adept' },
	{ solved: 120, name: 'Master of the temple' },
	{ solved: 180, name: 'Grandmaster of the temple' },
	{ solved: 250, name: 'Keeper of the temple' },
	{ solved: 350, name: 'God of the temple' },
];

export function loadProgress(): WorldProgress {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WorldProgress | null;
		if (saved && typeof saved.solved === 'number' && saved.rooms && typeof saved.rooms === 'object') return saved;
	} catch {
		// a damaged entry starts over
	}
	return { rooms: {}, solved: 0 };
}

export function saveProgress(progress: WorldProgress): void {
	localStorage.setItem(KEY, JSON.stringify(progress));
}

export function roomOf(progress: WorldProgress, slug: string): RoomProgress {
	return progress.rooms[slug] ?? { read: false, solved: 0 };
}

/** A room's share done, 0 to 1: half for reading the lesson, half for its puzzles. */
export function roomShare(room: RoomProgress): number {
	return (Number(room.read) + Math.min(room.solved, ROOM_PUZZLES) / ROOM_PUZZLES) / 2;
}

/** The whole temple's share done, 0 to 1. */
export function templeShare(progress: WorldProgress, slugs: string[]): number {
	if (!slugs.length) return 0;
	return slugs.reduce((sum, slug) => sum + roomShare(roomOf(progress, slug)), 0) / slugs.length;
}

/** The rank for a number of solved puzzles, with how far it is to the next one. */
export function rankOf(solved: number) {
	// the ranks go up in order: the last one reached is the count of reached ones, less one
	const index = Math.max(0, RANKS.filter((rank) => solved >= rank.solved).length - 1);
	const rank = RANKS[index];
	const next = RANKS[index + 1] ?? null;
	return {
		level: index + 1,
		name: rank.name,
		next: next?.name ?? null,
		/** Puzzles still to solve for the next rank. */
		left: next ? next.solved - solved : 0,
		/** 0 to 1 of the way to the next rank. */
		share: next ? (solved - rank.solved) / (next.solved - rank.solved) : 1,
	};
}

const SEEN_KEY = 'world-seen-puzzles';

/** The puzzles already put on a table in this browser, so they do not come back while new ones are left. */
export function loadSeen(): Set<string> {
	try {
		const saved = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
		return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
	} catch {
		return new Set();
	}
}

export function saveSeen(seen: Set<string>): void {
	localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
}
