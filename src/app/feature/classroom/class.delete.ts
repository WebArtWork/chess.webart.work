import type { Firestore } from 'firebase/firestore';

/** Firestore takes at most 500 writes per batch. */
const BATCH_SIZE = 400;

/**
 * Deletes a class with its lessons and their games and players: Firestore does not delete
 * subcollections with their parent, so they go first. One class at a time: the rules read the class
 * to allow each delete, and a batch may read only 20 documents.
 */
export async function deleteClass(db: Firestore, id: string): Promise<void> {
	const { collection, deleteDoc, doc, getDocs, writeBatch } = await import('firebase/firestore');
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
	await deleteDoc(doc(db, 'classes', id));
}
