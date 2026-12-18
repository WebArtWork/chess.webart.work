import { afterNextRender, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../feature/auth/auth.service';
import { ClassItem } from '../../feature/classroom/classroom.interface';
import { ClassesService } from '../../feature/classroom/classes.service';
import { TPipe } from '../../feature/i18n/t.pipe';

/**
 * A tournament's invite link, `/tournament/{id}`. Players already in it go straight to the
 * tournament; anyone else signed in sees what it is and joins with one tap.
 */
@Component({
	imports: [RouterLink, TPipe],
	templateUrl: './tournament-join.component.html',
})
export class TournamentJoinComponent {
	private readonly _classes = inject(ClassesService);
	private readonly _auth = inject(AuthService);
	private readonly _router = inject(Router);
	private readonly _id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

	protected readonly user = this._auth.user;
	protected readonly item = signal<ClassItem | null>(null);
	protected readonly loading = signal(true);
	/** The tournament does not exist, or its link was turned off. */
	protected readonly missing = signal(false);
	protected readonly joining = signal(false);
	protected readonly failed = signal(false);
	protected readonly signInLink = `/sign-in`;
	protected readonly next = `/tournament/${this._id}`;

	constructor() {
		afterNextRender(() => void this._load());
	}

	protected async join() {
		const item = this.item();
		if (!item || this.joining()) return;
		this.joining.set(true);
		this.failed.set(false);
		try {
			await this._classes.join(item);
			await this._router.navigate(['/lesson', item.id], { replaceUrl: true });
		} catch (error) {
			console.error('Could not join the tournament.', error);
			this.failed.set(true);
		} finally {
			this.joining.set(false);
		}
	}

	private async _load() {
		const user = await this._auth.whenReady();
		if (!user) {
			this.loading.set(false);
			return;
		}
		try {
			const item = await this._classes.get(this._id);
			if (!item) {
				this.missing.set(true);
				return;
			}
			if (item.ownerUid === user.uid || item.memberUids.includes(user.uid)) {
				await this._router.navigate(['/lesson', item.id], { replaceUrl: true });
				return;
			}
			this.item.set(item);
		} catch (error) {
			// the rules refuse a tournament whose link is off, the same as one that is gone
			console.error('Could not open the tournament.', error);
			this.missing.set(true);
		} finally {
			this.loading.set(false);
		}
	}
}
