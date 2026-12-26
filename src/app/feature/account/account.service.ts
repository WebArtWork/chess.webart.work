import { inject, Service } from '@angular/core';
import type { User } from 'firebase/auth';
import { deleteClass } from '../classroom/class.delete';
import { FirebaseService } from '../firebase/firebase.service';

/**
 * Subcollections of `users/{uid}`; see firestore.rules. Progress goes before the events: without it
 * the rules let no new event in.
 */
const USER_COLLECTIONS = ['games', 'progress', 'events', 'openings', 'friends'];
/** Firestore allows 500 writes per batch. */
const BATCH_SIZE = 400;

/** `users/{uid}` in Firestore. Rules: firestore.rules. */
@Service()
export class AccountService {
	private readonly _firebase = inject(FirebaseService);

	/**
	 * Keeps the signed-in user's name, email and photo on their profile document.
	 * Never blocks or fails sign-in: the profile page reads from the Auth user itself.
	 */
	async saveIdentity(user: User): Promise<void> {
		try {
			const db = await this._firebase.firestore();
			if (!db) return;

			const { doc, getDoc, serverTimestamp, setDoc, updateDoc } = await import('firebase/firestore');
			const ref = doc(db, 'users', user.uid);
			const identity = {
				displayName: user.displayName ?? '',
				email: user.email ?? '',
				photoUrl: user.photoURL ?? '',
			};

			if ((await getDoc(ref)).exists()) {
				await updateDoc(ref, { ...identity, updatedAt: serverTimestamp() });
			} else {
				await setDoc(ref, { ...identity, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
			}
		} catch (error) {
			console.error('Could not save the profile document.', error);
		}
	}

	/**
	 * Deletes everything stored for the user: saved games, rating history, progress, friends, the classes
	 * they own, the nick and the profile document. Subcollections go first; Firestore does not delete them with their parent.
	 */
	async deleteData(uid: string): Promise<void> {
		const db = await this._firebase.firestore();
		if (!db) throw new Error('Firestore is only available in the browser.');

		const { arrayRemove, collection, doc, getDoc, getDocs, query, updateDoc, where, writeBatch } = await import('firebase/firestore');
		const owned = await getDocs(query(collection(db, 'classes'), where('ownerUid', '==', uid)));
		for (const item of owned.docs) await deleteClass(db, item.id);
		// the classes of others: their name in each lesson, then their place in the class
		const joined = await getDocs(query(collection(db, 'classes'), where('memberUids', 'array-contains', uid)));
		for (const item of joined.docs) {
			const lessons = (await getDocs(collection(item.ref, 'lessons'))).docs;
			const last = writeBatch(db);
			for (const lesson of lessons.slice(0, BATCH_SIZE)) last.delete(doc(lesson.ref, 'players', uid));
			await last.commit();
			await updateDoc(item.ref, { memberUids: arrayRemove(uid) });
		}
		const remove = async (docs: { ref: Parameters<ReturnType<typeof writeBatch>['delete']>[0] }[]) => {
			for (let i = 0; i < docs.length; i += BATCH_SIZE) {
				const batch = writeBatch(db);
				for (const item of docs.slice(i, i + BATCH_SIZE)) batch.delete(item.ref);
				await batch.commit();
			}
		};
		for (const name of USER_COLLECTIONS) await remove((await getDocs(collection(db, 'users', uid, name))).docs);
		// the profile and the nick it names go together, so the nick is free again
		const nick = String((await getDoc(doc(db, 'users', uid))).data()?.['nick'] ?? '');
		const last = writeBatch(db);
		if (nick) last.delete(doc(db, 'nicks', nick));
		last.delete(doc(db, 'users', uid));
		await last.commit();
	}
}
