import { Component, inject } from '@angular/core';
import { LessonToolbarService, LessonView } from '../../feature/classroom/lesson-toolbar.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../icon/icon.data';

/**
 * The controls of the open class lesson or tournament: its views and Ready. In the top bar on the lesson's own
 * page, and at the desk of the World, where the top bar is out of reach in full screen.
 */
@Component({
	selector: 'app-lesson-toolbar',
	imports: [IconComponent, TPipe],
	template: `
		<div class="flex items-center" role="group" [attr.aria-label]="'Lesson view' | t">
			@for (item of views; track item.id) {
				<button
					class="ds-btn ds-btn-ghost size-10 !p-0"
					[class.bg-soft]="lesson.view() === item.id"
					type="button"
					[attr.aria-pressed]="lesson.view() === item.id"
					[attr.aria-label]="item.label | t"
					[attr.title]="item.label | t"
					(click)="lesson.view.set(item.id)"
				>
					<app-icon [name]="item.icon" />
				</button>
			}
		</div>
		<button
			class="ds-btn size-10 !p-0"
			[class]="lesson.ready() ? 'ds-btn-primary !bg-ok !border-ok !text-white' : 'ds-btn-outline'"
			type="button"
			[disabled]="!lesson.canReady()"
			[attr.aria-pressed]="lesson.ready()"
			[attr.aria-label]="'Ready to play' | t"
			[attr.title]="'Ready to play' | t"
			(click)="lesson.toggleReady$.next()"
		>
			<app-icon name="check" />
		</button>
	`,
	host: { class: 'flex shrink-0 items-center gap-1 sm:gap-2' },
})
export class LessonToolbarComponent {
	protected readonly lesson = inject(LessonToolbarService);
	protected readonly views: { id: LessonView; label: string; icon: IconName }[] = [
		{ id: 'theory', label: 'Theory', icon: 'study' },
		{ id: 'game', label: 'Game', icon: 'play' },
		{ id: 'tournament', label: 'Tournament', icon: 'trophy' },
	];
}
