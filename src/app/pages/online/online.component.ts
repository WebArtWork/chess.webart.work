import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ModalService } from '@wawjs/ngx-ui';
import { EmailQrModalComponent } from '../../components/email-qr/email-qr-modal.component';
import { IconComponent } from '../../components/icon/icon.component';
import { AuthService } from '../../feature/auth/auth.service';
import { shortDays, upcomingLessons } from '../../feature/classroom/classroom.const';
import { environment } from '../../../environments/environment';
import { ClassItem } from '../../feature/classroom/classroom.interface';
import { LessonItem } from '../../feature/classroom/lesson.interface';
import { ClassesService } from '../../feature/classroom/classes.service';
import { LessonService } from '../../feature/classroom/lesson.service';
import { Friend, FriendsError, FriendsService } from '../../feature/friends/friends.service';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';

/** Classes shown on the home page; the rest are one tap away on the Class page. */
const SHOWN_CLASSES = 3;
/** Classes checked for their tournaments. */
const CHECKED_CLASSES = 10;

/** A class's tournaments: one under way, the next by its schedule, the last one played. */
export interface ClassTournaments {
	item: ClassItem;
	live: boolean;
	next: Date | null;
	last: Date | null;
}

/**
 * Online: playing with people. Tournaments of your classes (under way, next, last), your classes,
 * and friends you added by nick.
 */
@Component({
	imports: [IconComponent, RouterLink, TPipe],
	templateUrl: './online.component.html',
})
export class OnlineComponent {
	private readonly _classes = inject(ClassesService);
	private readonly _lessons = inject(LessonService);
	private readonly _friends = inject(FriendsService);
	private readonly _modal = inject(ModalService);
	private readonly _i18n = inject(I18nService);
	private readonly _auth = inject(AuthService);
	protected readonly user = this._auth.user;

	protected readonly loading = signal(true);
	protected readonly failed = signal(false);
	protected readonly classes = signal<ClassItem[]>([]);
	/** Only real classes: tournaments without a class are listed with the tournaments. */
	protected readonly groups = computed(() => this.classes().filter((item) => item.kind === 'class'));
	protected readonly shownClasses = computed(() => this.groups().slice(0, SHOWN_CLASSES));
	/** Tournaments under way first, then by the next one. */
	protected readonly tournaments = signal<ClassTournaments[]>([]);

	protected readonly nick = signal('');
	protected readonly editingNick = signal(false);
	protected readonly nickError = signal<string | null>(null);
	protected readonly friends = signal<Friend[]>([]);
	protected readonly addError = signal<string | null>(null);
	protected readonly added = signal<string | null>(null);
	protected readonly busy = signal(false);
	/** The tournament whose Delete was tapped once; a second tap deletes it. */
	protected readonly confirmDelete = signal<string | null>(null);
	protected readonly deleting = signal<string | null>(null);

	constructor() {
		afterNextRender(() => void this._load());
	}

	/** "Wednesday, 17 December" in the app language. */
	protected dateLabel(date: Date): string {
		const locale = environment.languages.find((item) => item.code === this._i18n.language())?.htmlLang ?? 'en';
		return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
	}

	protected timeLabel(date: Date): string {
		return date.toTimeString().slice(0, 5);
	}

	protected days(item: ClassItem): string {
		return shortDays(item, (text) => this._i18n.t(text));
	}

	/** The user's email as a QR code, for a class owner to scan. */
	protected showQr() {
		this._modal.show({
			component: EmailQrModalComponent,
			size: 'small',
			ariaLabelledBy: 'email-qr-title',
			email: this.user()?.email?.toLowerCase() ?? '',
		});
	}

	protected async removeTournament(item: ClassItem) {
		if (this.deleting()) return;
		if (this.confirmDelete() !== item.id) {
			this.confirmDelete.set(item.id);
			return;
		}
		this.confirmDelete.set(null);
		this.deleting.set(item.id);
		try {
			await this._classes.remove(item.id);
			this.classes.update((list) => list.filter((other) => other.id !== item.id));
			this.tournaments.update((list) => list.filter((entry) => entry.item.id !== item.id));
		} catch (error) {
			console.error('Could not delete the tournament.', error);
			this.failed.set(true);
		} finally {
			this.deleting.set(null);
		}
	}

	protected async saveNick(value: string) {
		if (this.busy()) return;
		this.busy.set(true);
		this.nickError.set(null);
		try {
			this.nick.set(await this._friends.setNick(value));
			this.editingNick.set(false);
		} catch (error) {
			this.nickError.set(this._message(error));
		} finally {
			this.busy.set(false);
		}
	}

	protected async addFriend(input: HTMLInputElement) {
		if (this.busy() || !input.value.trim()) return;
		this.busy.set(true);
		this.addError.set(null);
		this.added.set(null);
		try {
			const friend = await this._friends.add(input.value);
			this.friends.update((list) => [friend, ...list]);
			this.added.set(friend.name || '@' + friend.nick);
			input.value = '';
		} catch (error) {
			this.addError.set(this._message(error));
		} finally {
			this.busy.set(false);
		}
	}

	protected async removeFriend(friend: Friend) {
		if (this.busy()) return;
		this.busy.set(true);
		try {
			await this._friends.remove(friend.uid);
			this.friends.update((list) => list.filter((other) => other.uid !== friend.uid));
		} catch (error) {
			this.addError.set(this._message(error));
		} finally {
			this.busy.set(false);
		}
	}

	private async _load() {
		const user = await this._auth.whenReady();
		if (!user) {
			this.loading.set(false);
			return;
		}
		try {
			const [classes, nick, friends] = await Promise.all([this._classes.list(), this._friends.myNick(), this._friends.list()]);
			this.classes.set(classes);
			this.nick.set(nick);
			this.friends.set(friends);
			const latest = await Promise.all(
				classes.slice(0, CHECKED_CLASSES).map((item) => this._lessons.latest(item.id).catch(() => null)),
			);
			this.tournaments.set(tournaments(classes.slice(0, CHECKED_CLASSES), latest, new Date()));
		} catch (error) {
			console.error('Could not load classes and friends.', error);
			this.failed.set(true);
		} finally {
			this.loading.set(false);
		}
	}

	private _message(error: unknown): string {
		if (error instanceof FriendsError) return this._i18n.t(error.message);
		console.error(error);
		return this._i18n.t('Something went wrong. Check your connection and try again.');
	}
}

/** Each class's tournaments; under way first, then the soonest next one, then the rest. */
function tournaments(classes: ClassItem[], latest: (LessonItem | null)[], now: Date): ClassTournaments[] {
	const rank = (entry: ClassTournaments) => (entry.live ? -Infinity : (entry.next?.getTime() ?? Infinity));
	return classes
		.map((item, i) => {
			const lesson = latest[i];
			return {
				item,
				live: lesson?.status === 'open',
				next: item.weekly ? (upcomingLessons(item, now, 1)[0] ?? null) : null,
				last: lesson?.status === 'finished' ? (lesson.finishedAt ?? lesson.createdAt) : null,
			};
		})
		.sort((a, b) => rank(a) - rank(b));
}
