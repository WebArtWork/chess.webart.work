import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { PreferencesComponent } from '../../components/preferences/preferences.component';
import { AvatarService } from '../../feature/account/avatar.service';
import { AuthService } from '../../feature/auth/auth.service';
import { DailyService } from '../../feature/chess/daily.service';
import { FriendsService } from '../../feature/friends/friends.service';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { ProgressService } from '../../feature/progress/progress.service';
import { PracticeService } from '../../feature/practice/practice.service';

@Component({
	imports: [IconComponent, PreferencesComponent, RouterLink, TPipe],
	templateUrl: './profile.component.html',
})
export class ProfileComponent {
	private readonly _auth = inject(AuthService);
	private readonly _router = inject(Router);
	private readonly _i18n = inject(I18nService);

	protected readonly user = this._auth.user;
	/** The user's nick: undefined while it loads, '' before one is picked. */
	protected readonly nick = signal<string | undefined>(undefined);
	protected readonly avatar = inject(AvatarService);
	protected readonly photoBusy = signal(false);
	protected readonly photoError = signal<string | null>(null);
	protected readonly stats = signal(inject(DailyService).summary());
	protected readonly practice = inject(PracticeService).stats;
	protected readonly progress = inject(ProgressService);
	protected readonly signingOut = signal(false);
	protected readonly confirmingDelete = signal(false);
	protected readonly deleting = signal(false);

	constructor() {
		const friends = inject(FriendsService);
		afterNextRender(() => {
			friends.myNick().then(
				(nick) => this.nick.set(nick),
				(error) => console.error('Could not load the nick.', error),
			);
		});
	}

	protected async pickPhoto(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = '';
		if (file) await this._photo(() => this.avatar.set(file));
	}

	protected async removePhoto() {
		await this._photo(() => this.avatar.remove());
	}

	private async _photo(action: () => Promise<void>) {
		if (this.photoBusy()) return;
		this.photoBusy.set(true);
		this.photoError.set(null);
		try {
			await action();
		} catch (error) {
			console.error('Could not change the photo.', error);
			const message = (error as Error).message;
			this.photoError.set(
				this._i18n.t(message.startsWith('Pick') || message.startsWith('This picture') ? message : 'Could not save the photo. Check your connection and try again.'),
			);
		} finally {
			this.photoBusy.set(false);
		}
	}
	protected readonly deleteError = signal<string | null>(null);
	/** The technical code behind `deleteError`, so a failed deletion can be reported and fixed. */
	protected readonly deleteDetail = signal('');
	protected readonly round = Math.round;
	protected readonly name = computed(() => this.user()?.displayName || this.user()?.email || this._i18n.t('Player'));
	protected readonly initial = computed(() => this.name().trim().charAt(0).toUpperCase());

	protected async signOut() {
		this.signingOut.set(true);
		try {
			await this._auth.signOut();
			await this._router.navigateByUrl('/');
		} finally {
			this.signingOut.set(false);
		}
	}

	protected async deleteAccount() {
		this.deleting.set(true);
		this.deleteError.set(null);
		this.deleteDetail.set('');
		try {
			await this._auth.deleteAccount();
			// a full reload, so no progress from the deleted account stays in memory
			window.location.assign('/');
		} catch (error) {
			console.error('Could not delete the account.', error);
			const { code, message } = error as { code?: string; message?: string };
			this.deleteDetail.set([code, message].filter(Boolean).join(': ').slice(0, 300));
			const closed = (error as { code?: string }).code === 'auth/popup-closed-by-user';
			this.deleteError.set(
				closed ? 'Sign-in was cancelled, so nothing was deleted.' : 'Could not delete your account. Check your connection and try again.',
			);
			this.deleting.set(false);
		}
	}
}
