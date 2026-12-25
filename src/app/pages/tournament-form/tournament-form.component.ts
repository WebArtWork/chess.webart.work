import { afterNextRender, Component, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DEFAULT_TIME_CONTROL, TIME_CONTROLS } from '../../feature/classroom/classroom.const';
import { ClassesService } from '../../feature/classroom/classes.service';
import { Friend, FriendsService } from '../../feature/friends/friends.service';
import { TPipe } from '../../feature/i18n/t.pipe';

/** A tournament without a class: a name, a clock, friends to invite and an invite link. */
@Component({
	selector: 'app-tournament-form',
	imports: [RouterLink, TPipe],
	templateUrl: './tournament-form.component.html',
})
export class TournamentFormComponent {
	/** Shown inside another page (the World's tournament hall): it stays there and says what was made. */
	readonly embedded = input(false);
	/** The new tournament's id, when embedded. */
	readonly created = output<string>();
	readonly cancelled = output<void>();
	private readonly _classes = inject(ClassesService);
	private readonly _friends = inject(FriendsService);
	private readonly _router = inject(Router);

	protected readonly timeControls = TIME_CONTROLS;
	protected readonly title = signal('');
	protected readonly timeControl = signal(DEFAULT_TIME_CONTROL);
	protected readonly joinByLink = signal(true);
	protected readonly friends = signal<Friend[] | null>(null);
	protected readonly picked = signal<string[]>([]);
	protected readonly submitted = signal(false);
	protected readonly saving = signal(false);
	protected readonly failed = signal(false);

	constructor() {
		afterNextRender(() => {
			this._friends.list().then(
				(list) => this.friends.set(list),
				(error) => {
					console.error('Could not load friends.', error);
					this.friends.set([]);
				},
			);
		});
	}

	protected toggle(uid: string) {
		this.picked.update((list) => (list.includes(uid) ? list.filter((item) => item !== uid) : [...list, uid]));
	}

	protected value(event: Event): string {
		return (event.target as HTMLInputElement).value;
	}

	protected checked(event: Event): boolean {
		return (event.target as HTMLInputElement).checked;
	}

	protected async submit(event: Event) {
		event.preventDefault();
		this.submitted.set(true);
		const title = this.title().trim();
		if (!title || title.length > 200 || this.saving()) return;
		this.saving.set(true);
		this.failed.set(false);
		try {
			const id = await this._classes.createTournament({
				title,
				timeControl: this.timeControl(),
				memberUids: this.picked(),
				joinByLink: this.joinByLink(),
			});
			if (this.embedded()) this.created.emit(id);
			else await this._router.navigate(['/lesson', id]);
		} catch (error) {
			console.error('Could not create the tournament.', error);
			this.failed.set(true);
		} finally {
			this.saving.set(false);
		}
	}
}
