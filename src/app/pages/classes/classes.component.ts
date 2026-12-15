import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../feature/auth/auth.service';
import { shortDays } from '../../feature/classroom/classroom.const';
import { ClassItem } from '../../feature/classroom/classroom.interface';
import { ClassesService } from '../../feature/classroom/classes.service';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';

/** The Class hub: the weekly classes you lead or were invited to. */
@Component({
	imports: [RouterLink, TPipe],
	templateUrl: './classes.component.html',
})
export class ClassesComponent {
	private readonly _classes = inject(ClassesService);
	private readonly _i18n = inject(I18nService);
	protected readonly user = inject(AuthService).user;

	protected readonly classes = signal<ClassItem[]>([]);
	protected readonly loading = signal(true);
	protected readonly failed = signal(false);
	/** The class whose Delete was tapped once; a second tap deletes it. */
	protected readonly confirmDelete = signal<string | null>(null);
	protected readonly deleting = signal<string | null>(null);
	protected readonly deleteFailed = signal(false);

	constructor() {
		void this._load();
	}

	protected days(item: ClassItem): string {
		return shortDays(item, (text) => this._i18n.t(text));
	}

	protected async remove(item: ClassItem) {
		if (this.deleting()) return;
		if (this.confirmDelete() !== item.id) {
			this.confirmDelete.set(item.id);
			return;
		}
		this.confirmDelete.set(null);
		this.deleting.set(item.id);
		this.deleteFailed.set(false);
		try {
			await this._classes.remove(item.id);
			this.classes.update((list) => list.filter((other) => other.id !== item.id));
		} catch (error) {
			console.error('Could not delete the class.', error);
			this.deleteFailed.set(true);
		} finally {
			this.deleting.set(null);
		}
	}

	private async _load() {
		try {
			// tournaments without a class are on the Online page
			this.classes.set((await this._classes.list()).filter((item) => item.kind === 'class'));
		} catch (error) {
			console.error('Could not load the classes.', error);
			this.failed.set(true);
		} finally {
			this.loading.set(false);
		}
	}
}
