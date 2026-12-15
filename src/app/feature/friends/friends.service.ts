import { inject, Service } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../firebase/firebase.service';

export interface Friend {
	uid: string;
	nick: string;
	name: string;
}

/** 3 to 20 lowercase Latin letters, digits or underscores; the rules check the same. */
export const NICK_PATTERN = /^[a-z0-9_]{3,20}$/;

/** A nick as typed: trimmed, without a leading @, lowercase. */
export function normalizeNick(value: string): string {
	return value.trim().replace(/^@/, '').toLowerCase();
}

/** Raised with a message the page shows as is (after translation). */
export class FriendsError extends Error {}

/**
 * Nicknames and friends. `nicks/{nick}` points to its owner and is readable by exact nick only;
 * `users/{uid}.nick` names the user's own nick; `users/{uid}/friends/{uid}` is the user's private
 * list of people added by nick. Rules: firestore.rules.
 */
@Service()
export class FriendsService {
	private readonly _firebase = inject(FirebaseService);
	private readonly _auth = inject(AuthService);

	/** The signed-in user's nick, or '' before they pick one. */
	async myNick(): Promise<string> {
		const { db, uid } = await this._context();
		const { doc, getDoc } = await import('firebase/firestore');
		const snapshot = await getDoc(doc(db, 'users', uid));
		return String(snapshot.data()?.['nick'] ?? '');
	}

	/** Takes a new nick, and frees the old one, in one step. */
	async setNick(value: string): Promise<string> {
		const nick = normalizeNick(value);
		if (!NICK_PATTERN.test(nick)) throw new FriendsError('Use 3 to 20 Latin letters, digits or _.');
		const { db, uid, name } = await this._context();
		const { doc, getDoc, serverTimestamp, writeBatch } = await import('firebase/firestore');
		const userRef = doc(db, 'users', uid);
		const old = String((await getDoc(userRef)).data()?.['nick'] ?? '');
		if (old === nick) return nick;
		const taken = await getDoc(doc(db, 'nicks', nick));
		if (taken.exists()) throw new FriendsError('This nick is taken. Try another.');

		const batch = writeBatch(db);
		batch.set(doc(db, 'nicks', nick), { uid, name, createdAt: serverTimestamp() });
		if (old) batch.delete(doc(db, 'nicks', old));
		batch.update(userRef, { nick, updatedAt: serverTimestamp() });
		await batch.commit();
		return nick;
	}

	/** Newest first. */
	async list(): Promise<Friend[]> {
		const { db, uid } = await this._context();
		const { collection, getDocs } = await import('firebase/firestore');
		const snapshot = await getDocs(collection(db, 'users', uid, 'friends'));
		return snapshot.docs
			.map((item) => ({
				uid: item.id,
				nick: String(item.data()['nick'] ?? ''),
				name: String(item.data()['name'] ?? ''),
				at: (item.data()['createdAt'] as { toMillis?: () => number } | null)?.toMillis?.() ?? Infinity,
			}))
			.sort((a, b) => b.at - a.at)
			.map(({ at: _at, ...friend }) => friend);
	}

	/** Finds a user by their exact nick and adds them. */
	async add(value: string): Promise<Friend> {
		const nick = normalizeNick(value);
		if (!NICK_PATTERN.test(nick)) throw new FriendsError('No one has this nick.');
		const { db, uid } = await this._context();
		const { doc, getDoc, serverTimestamp, setDoc } = await import('firebase/firestore');
		const found = await getDoc(doc(db, 'nicks', nick));
		if (!found.exists()) throw new FriendsError('No one has this nick.');
		const friendUid = String(found.data()['uid']);
		if (friendUid === uid) throw new FriendsError('This is your own nick.');
		const friend = { uid: friendUid, nick, name: String(found.data()['name'] ?? '') };
		const ref = doc(db, 'users', uid, 'friends', friendUid);
		if ((await getDoc(ref)).exists()) throw new FriendsError('Already in your friends.');
		await setDoc(ref, { nick, name: friend.name, createdAt: serverTimestamp() });
		return friend;
	}

	async remove(friendUid: string): Promise<void> {
		const { db, uid } = await this._context();
		const { deleteDoc, doc } = await import('firebase/firestore');
		await deleteDoc(doc(db, 'users', uid, 'friends', friendUid));
	}

	private async _context() {
		const user = await this._auth.whenReady();
		const db = await this._firebase.firestore();
		if (!user || !db) throw new Error('Sign in to use friends.');
		return { db, uid: user.uid, name: (user.displayName ?? '').slice(0, 200) };
	}
}
