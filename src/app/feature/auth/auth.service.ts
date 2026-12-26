import { inject, Service, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import type { User } from 'firebase/auth';
import { AccountService } from '../account/account.service';
import { FirebaseService } from '../firebase/firebase.service';
import { clearPending } from '../progress/progress.queue';

/** The account last signed in here, for the time before Firebase has checked the session. */
const SESSION_KEY = 'wawchess_uid';

/**
 * Progress kept in the browser (daily, rating and pawns, puzzle practice, review queue, theory lessons,
 * the World and its coins); removed with the account.
 */
const LOCAL_PROGRESS_KEYS = [
	'wawchess_daily',
	'wawchess_progress',
	'wawchess_quiz',
	'wawchess_review',
	'wawchess_theory',
	'world-progress',
	'world-seen-puzzles',
	'coins',
];

/** How long the saved session may take to be checked before the app carries on as signed out. */
const SESSION_CHECK_MS = 4000;

/** Google and Apple sign-in through Firebase Auth. */
@Service()
export class AuthService {
	private readonly _firebase = inject(FirebaseService);
	private readonly _account = inject(AccountService);

	/** `undefined` until Firebase restores the session; `null` when signed out. */
	readonly user = signal<User | null | undefined>(undefined);

	private _ready: Promise<void> | null = null;

	/**
	 * Resolves with the current user once Firebase has checked the persisted session.
	 * Only the first check is awaited; later calls read the live `user` signal.
	 */
	async whenReady(): Promise<User | null> {
		this._ready ??= this._restore();
		await this._ready;
		return this.user() ?? null;
	}

	/**
	 * Who earns what is done now. Without a network the session check can fail or take longer than
	 * SESSION_CHECK_MS, and `user` is empty although nobody signed out: then the last account here.
	 */
	accountUid(): string | null {
		const user = this.user();
		if (user) return user.uid;
		try {
			return localStorage.getItem(SESSION_KEY);
		} catch {
			return null;
		}
	}

	async signInWithGoogle(): Promise<User> {
		const auth = await this._firebase.auth();
		if (!auth) throw new Error('Sign-in is only available in the browser.');

		const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
		const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
		this.user.set(user);
		await this._account.saveIdentity(user);
		return user;
	}

	async signInWithApple(): Promise<User> {
		const auth = await this._firebase.auth();
		if (!auth) throw new Error('Sign-in is only available in the browser.');

		const { signInWithCredential, signInWithPopup } = await import('firebase/auth');
		const { user } = Capacitor.isNativePlatform()
			? await signInWithCredential(auth, await this._nativeAppleCredential())
			: await signInWithPopup(auth, await this._appleProvider());
		this.user.set(user);
		await this._account.saveIdentity(user);
		return user;
	}

	async signOut(): Promise<void> {
		const auth = await this._firebase.auth();
		if (auth) {
			const { signOut } = await import('firebase/auth');
			await signOut(auth);
		}
		this._remember(null);
		this.user.set(null);
	}

	/**
	 * Deletes the account and everything stored for it, then the progress kept on this device.
	 * Firebase only deletes a user who signed in recently, so this asks for Google sign-in again first;
	 * that also confirms it is really the owner. Apple accounts also get their Apple token revoked.
	 */
	async deleteAccount(): Promise<void> {
		const auth = await this._firebase.auth();
		const user = auth?.currentUser;
		if (!user) throw new Error('Not signed in.');

		const { deleteUser, GoogleAuthProvider, OAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, revokeAccessToken } = await import('firebase/auth');
		const isApple = user.providerData.some((info) => info.providerId === 'apple.com');
		if (isApple) {
			let token: string | undefined;
			if (Capacitor.isNativePlatform()) {
				// the native Apple sheet gives an authorization code, which Firebase accepts to revoke the Apple grant
				const apple = await this._nativeApple();
				await reauthenticateWithCredential(user, apple.credential);
				token = apple.authorizationCode;
			} else {
				const result = await reauthenticateWithPopup(user, await this._appleProvider());
				token = OAuthProvider.credentialFromResult(result)?.accessToken;
			}
			await this._account.deleteData(user.uid);
			if (token) await revokeAccessToken(auth, token).catch((error) => console.error(error));
		} else {
			await reauthenticateWithPopup(user, new GoogleAuthProvider());
			await this._account.deleteData(user.uid);
		}
		await deleteUser(user);
		for (const key of LOCAL_PROGRESS_KEYS) localStorage.removeItem(key);
		clearPending(user.uid);
		this._remember(null);
		this.user.set(null);
	}

	/** The system Sign in with Apple sheet; Firebase JS signs in with the returned token, so the web session stays the single source of truth. */
	private async _nativeAppleCredential() {
		return (await this._nativeApple()).credential;
	}

	/** The Firebase credential from the Apple sheet, and the one-time code Apple needs to revoke the grant when the account is deleted. */
	private async _nativeApple() {
		const [{ FirebaseAuthentication }, { OAuthProvider }] = await Promise.all([
			import('@capacitor-firebase/authentication'),
			import('firebase/auth'),
		]);
		const { credential } = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
		if (!credential?.idToken) throw new Error('Apple did not return a token.');
		return {
			credential: new OAuthProvider('apple.com').credential({ idToken: credential.idToken, rawNonce: credential.nonce }),
			authorizationCode: credential.authorizationCode,
		};
	}

	private async _appleProvider() {
		const { OAuthProvider } = await import('firebase/auth');
		const provider = new OAuthProvider('apple.com');
		provider.addScope('email');
		provider.addScope('name');
		return provider;
	}

	private _remember(uid: string | null) {
		try {
			if (uid) localStorage.setItem(SESSION_KEY, uid);
			else localStorage.removeItem(SESSION_KEY);
		} catch {
			/* storage unavailable */
		}
	}

	private async _restore(): Promise<void> {
		const auth = await this._firebase.auth();
		if (!auth) {
			this.user.set(null);
			return;
		}

		const { onAuthStateChanged } = await import('firebase/auth');
		await new Promise<void>((resolve) => {
			let resolved = false;
			const done = () => {
				if (!resolved) {
					resolved = true;
					resolve();
				}
			};
			onAuthStateChanged(auth, (user) => {
				this._remember(user?.uid ?? null);
				this.user.set(user);
				done();
			});
			// If Firebase never answers (no network, a stalled web view), treat the visitor as signed out
			// instead of leaving the page that asked frozen; a late answer still updates `user`.
			setTimeout(() => {
				if (!resolved) this.user.set(null);
				done();
			}, SESSION_CHECK_MS);
		});
	}
}
