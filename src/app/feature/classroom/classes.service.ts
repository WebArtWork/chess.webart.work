import { inject, Service } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../firebase/firebase.service';
import { DEFAULT_TIME_CONTROL } from './classroom.const';
import { ClassInput, ClassItem, TournamentInput } from './classroom.interface';

const MAX_LIST = 100;
/** Firestore takes at most 500 writes per batch. */
const BATCH_SIZE = 400;

/** The classes the signed-in user owns or was invited to by email: `classes/{id}`. Rules: firestore.rules. */
@Service()
export class ClassesService {
	private readonly _firebase = inject(FirebaseService);
	private readonly _auth = inject(AuthService);

	/** Classes and tournaments you own or play in, newest first. */
	async list(): Promise<ClassItem[]> {
		const { db, uid, email } = await this._context();
		const { collection, getDocs, limit, or, query, where } = await import('firebase/firestore');
		const classes = collection(db, 'classes');
		const owned = where('ownerUid', '==', uid);
		// players added by uid are a query of their own: one array-contains per query
		const [byEmail, byUid] = await Promise.all([
			getDocs(
				email
					? query(classes, or(owned, where('emails', 'array-contains', email)), limit(MAX_LIST))
					: query(classes, owned, limit(MAX_LIST)),
			),
			getDocs(query(classes, where('memberUids', 'array-contains', uid), limit(MAX_LIST))),
		]);
		const found = new Map([...byEmail.docs, ...byUid.docs].map((doc) => [doc.id, this._toClass(doc.id, doc.data())]));
		return [...found.values()].sort((a, b) => (b.createdAt?.getTime() ?? Infinity) - (a.createdAt?.getTime() ?? Infinity));
	}

	async get(id: string): Promise<ClassItem | null> {
		const { db } = await this._context();
		const { doc, getDoc } = await import('firebase/firestore');
		const snapshot = await getDoc(doc(db, 'classes', id));
		return snapshot.exists() ? this._toClass(snapshot.id, snapshot.data()) : null;
	}

	/** Returns the id of the new class. */
	async create(input: ClassInput & Partial<Pick<ClassItem, 'kind' | 'memberUids' | 'joinByLink'>>): Promise<string> {
		const { db, uid, owner } = await this._context();
		const { addDoc, collection, serverTimestamp } = await import('firebase/firestore');
		const ref = await addDoc(collection(db, 'classes'), {
			...input,
			ownerUid: uid,
			...owner,
			createdAt: serverTimestamp(),
			updatedAt: serverTimestamp(),
		});
		return ref.id;
	}

	/** A tournament without a class: no schedule, players by uid. Returns its id. */
	async createTournament(input: TournamentInput): Promise<string> {
		return this.create({
			title: input.title,
			weekly: false,
			days: [],
			time: '',
			duration: 60,
			timeControl: input.timeControl,
			isPublic: false,
			emails: [],
			kind: 'tournament',
			memberUids: input.memberUids,
			joinByLink: input.joinByLink,
		});
	}

	/** Joins a tournament with its invite link: adds only yourself to its players. */
	async join(item: ClassItem): Promise<void> {
		const { db, uid } = await this._context();
		if (item.ownerUid === uid || item.memberUids.includes(uid)) return;
		const { doc, updateDoc } = await import('firebase/firestore');
		await updateDoc(doc(db, 'classes', item.id), { memberUids: [...item.memberUids, uid] });
	}

	/** Only the owner saves, so this also refreshes the creator's name and email on the class. */
	async update(id: string, input: ClassInput): Promise<void> {
		const { db, owner } = await this._context();
		const { doc, serverTimestamp, updateDoc } = await import('firebase/firestore');
		await updateDoc(doc(db, 'classes', id), { ...input, ...owner, updatedAt: serverTimestamp() });
	}

	/**
	 * Deletes a class the user owns, with its lessons and their games and players: Firestore does
	 * not delete subcollections with their parent, so they go first.
	 */
	async remove(id: string): Promise<void> {
		const { db } = await this._context();
		const { collection, doc, getDocs, writeBatch } = await import('firebase/firestore');
		const lessons = (await getDocs(collection(db, 'classes', id, 'lessons'))).docs;
		const children = (
			await Promise.all(
				lessons.flatMap((lesson) => [getDocs(collection(lesson.ref, 'games')), getDocs(collection(lesson.ref, 'players'))]),
			)
		).flatMap((snapshot) => snapshot.docs);
		const refs = [...children.map((item) => item.ref), ...lessons.map((item) => item.ref)];
		for (let i = 0; i < refs.length; i += BATCH_SIZE) {
			const batch = writeBatch(db);
			for (const ref of refs.slice(i, i + BATCH_SIZE)) batch.delete(ref);
			await batch.commit();
		}
		// the class last, so the rules can still read it while its lessons are removed
		const batch = writeBatch(db);
		batch.delete(doc(db, 'classes', id));
		await batch.commit();
	}

	private async _context() {
		const user = await this._auth.whenReady();
		const db = await this._firebase.firestore();
		if (!user || !db) throw new Error('Sign in to use classes.');
		// the rules only match invitations to a verified email
		const email = user.emailVerified ? user.email?.toLowerCase() : undefined;
		const owner = { ownerName: user.displayName ?? '', ownerEmail: user.email?.toLowerCase() ?? '' };
		return { db, uid: user.uid, email, owner };
	}

	private _toClass(id: string, data: Record<string, unknown>): ClassItem {
		const createdAt = data['createdAt'] as { toDate?: () => Date } | null | undefined;
		return {
			id,
			ownerUid: String(data['ownerUid'] ?? ''),
			ownerName: String(data['ownerName'] ?? ''),
			ownerEmail: String(data['ownerEmail'] ?? ''),
			title: String(data['title'] ?? ''),
			weekly: data['weekly'] !== false,
			days: Array.isArray(data['days']) ? (data['days'] as number[]) : [],
			time: String(data['time'] ?? ''),
			duration: Number(data['duration'] ?? 60),
			timeControl: String(data['timeControl'] ?? DEFAULT_TIME_CONTROL),
			isPublic: data['isPublic'] === true,
			emails: Array.isArray(data['emails']) ? (data['emails'] as string[]) : [],
			kind: data['kind'] === 'tournament' ? 'tournament' : 'class',
			memberUids: Array.isArray(data['memberUids']) ? (data['memberUids'] as string[]) : [],
			joinByLink: data['joinByLink'] === true,
			createdAt: createdAt?.toDate?.() ?? null,
		};
	}
}
