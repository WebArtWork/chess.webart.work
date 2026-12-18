/** What the class form edits, and what is saved in `classes/{id}`. */
export interface ClassInput {
	title: string;
	/**
	 * Meets on set days and at a set time. Off: the class has no schedule and runs tournaments whenever the
	 * owner starts one, e.g. a group preparing for a real tournament. Then `days` is empty and `time` is `''`.
	 * Classes saved before this existed are weekly.
	 */
	weekly: boolean;
	/** Meeting days, Monday = 0 to Sunday = 6. */
	days: number[];
	/** Local start time, 24h, e.g. `17:00`. */
	time: string;
	/** Minutes. */
	duration: number;
	/** Game clock as minutes per player + seconds added per move, e.g. `10+5`. */
	timeControl: string;
	isPublic: boolean;
	/** Class mates, lower case. They see the class once they sign in with this email. */
	emails: string[];
}

/**
 * `class` meets as a group; `tournament` is one tournament without a class: its players are
 * friends the owner added and whoever joins with the invite link. Both play in `lessons`.
 */
export type ClassKind = 'class' | 'tournament';

/** What creating a tournament without a class saves, besides a ClassInput with no schedule. */
export interface TournamentInput {
	title: string;
	timeControl: string;
	/** Friends the owner added, by uid. */
	memberUids: string[];
	/** Anyone signed in who has the link can join. */
	joinByLink: boolean;
}

/** A class as stored in Firestore. */
export interface ClassItem extends ClassInput {
	id: string;
	kind: ClassKind;
	/** Tournament players added by uid: the owner's friends and those who joined by link. */
	memberUids: string[];
	joinByLink: boolean;
	ownerUid: string;
	/** The creator's name and email, copied when the class is saved so class mates can see who leads it. Empty on older classes until the owner saves them again. */
	ownerName: string;
	ownerEmail: string;
	createdAt: Date | null;
}
