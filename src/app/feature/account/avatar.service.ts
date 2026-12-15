import { computed, effect, inject, Service, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../firebase/firebase.service';

/** The avatar is stored square, this many pixels a side: sharp at the 80 px profile size on 2x screens. */
const AVATAR_SIZE = 160;
/** About 10–20 kB as a JPEG data URL; the rules allow up to 100 000 characters. */
const AVATAR_QUALITY = 0.85;

/**
 * The user's own avatar: a photo they uploaded, kept as a small JPEG on `users/{uid}.avatar`,
 * or else the photo of their Google or Apple account. Rules: firestore.rules.
 */
@Service()
export class AvatarService {
	private readonly _auth = inject(AuthService);
	private readonly _firebase = inject(FirebaseService);

	/** The uploaded photo: undefined until read, '' when there is none. */
	private readonly _custom = signal<string | undefined>(undefined);
	readonly hasCustom = computed(() => !!this._custom());
	/** What to show: the uploaded photo, else the account photo, else nothing. */
	readonly photo = computed(() => {
		const user = this._auth.user();
		if (!user) return null;
		return this._custom() || user.photoURL || null;
	});

	constructor() {
		effect(() => {
			const user = this._auth.user();
			this._custom.set(undefined);
			if (user) void this._load(user.uid);
		});
	}

	/** Crops the picture to a square, shrinks it and saves it. */
	async set(file: File): Promise<void> {
		const avatar = await squareJpeg(file);
		await this._save(avatar);
	}

	/** Back to the account photo. */
	async remove(): Promise<void> {
		await this._save('');
	}

	private async _save(avatar: string) {
		const user = await this._auth.whenReady();
		const db = await this._firebase.firestore();
		if (!user || !db) throw new Error('Sign in to change your photo.');
		const { doc, serverTimestamp, updateDoc } = await import('firebase/firestore');
		await updateDoc(doc(db, 'users', user.uid), { avatar, updatedAt: serverTimestamp() });
		this._custom.set(avatar);
	}

	private async _load(uid: string) {
		try {
			const db = await this._firebase.firestore();
			if (!db) return;
			const { doc, getDoc } = await import('firebase/firestore');
			const avatar = String((await getDoc(doc(db, 'users', uid))).data()?.['avatar'] ?? '');
			// the user may have signed out or changed while this was read
			if (this._auth.user()?.uid === uid) this._custom.set(avatar);
		} catch (error) {
			console.error('Could not load the avatar.', error);
		}
	}
}

/** The middle square of the picture, AVATAR_SIZE a side, as a JPEG data URL. */
async function squareJpeg(file: File): Promise<string> {
	if (!file.type.startsWith('image/')) throw new Error('Pick a picture.');
	const bitmap = await createImageBitmap(file).catch(() => {
		throw new Error('This picture could not be read. Try another one.');
	});
	const side = Math.min(bitmap.width, bitmap.height);
	const canvas = document.createElement('canvas');
	canvas.width = AVATAR_SIZE;
	canvas.height = AVATAR_SIZE;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('This picture could not be read. Try another one.');
	context.fillStyle = '#fff';
	context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
	context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
	bitmap.close();
	return canvas.toDataURL('image/jpeg', AVATAR_QUALITY);
}
