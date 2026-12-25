import { afterRenderEffect, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TPipe } from '../../feature/i18n/t.pipe';
import { PracticeOutcome } from '../../feature/practice/practice.flow';
import { AskLinkComponent } from '../ask-link/ask-link.component';

/**
 * The end of an attempt: right or wrong, what it earned, the explanation the page projects, and
 * Next (which takes focus, so Enter moves on), Retry after a miss, See the game, and
 * a link to report the position.
 */
@Component({
	selector: 'app-practice-result',
	imports: [AskLinkComponent, RouterLink, TPipe],
	template: `
		@let result = outcome();
		<section class="ds-card gap-3 p-4" aria-live="polite">
			<div class="flex items-center justify-between gap-3">
				<p class="text-lg font-semibold">{{ (result.solved ? 'Correct' : 'Incorrect') | t }}</p>
				<span class="flex gap-1.5">
					@let award = result.award;
					@if (award && award.pawns) {
						<span class="ds-badge">+{{ award.pawns }} ♟</span>
					}
					@if (award && award.delta !== null) {
						<span class="ds-badge" [class]="award.delta >= 0 ? 'ds-badge-safe' : 'ds-badge-danger'">{{ award.delta >= 0 ? '+' : '' }}{{ award.delta }}</span>
					} @else {
						<span class="ds-badge">{{ (result.retry ? 'Retry, not rated' : 'Played before, not rated') | t }}</span>
					}
				</span>
			</div>
			<ng-content />
			<div class="flex flex-wrap gap-2">
				<button #nextButton class="ds-btn ds-btn-primary" type="button" (click)="next.emit()">
					{{ (reviewing() ? 'Next review' : 'Next') | t }}
				</button>
				@if (!result.solved) {
					<button class="ds-btn ds-btn-outline" type="button" (click)="retry.emit()">{{ 'Retry' | t }}</button>
				}
				@if (game()) {
					<a class="ds-btn ds-btn-ghost" [routerLink]="['/library/games', game()]" [queryParams]="{ ply: ply() }">{{ 'See the game' | t }}</a>
				}
			</div>
			<app-ask-link [path]="path" [title]="title" [question]="item" />
		</section>
	`,
})
export class PracticeResultComponent {
	readonly outcome = input.required<PracticeOutcome>();
	readonly game = input<string | null>(null);
	readonly ply = input(0);
	readonly reviewing = input(false);
	readonly next = output();
	readonly retry = output();

	// a result shows only after its position, so its page and `?id=` are already in the address
	protected readonly path = inject(Router).url.split(/[?#]/)[0];
	protected readonly title = inject(Title).getTitle();
	protected readonly item = inject(ActivatedRoute).snapshot.queryParamMap.get('id') ?? '';

	private readonly _next = viewChild<ElementRef<HTMLElement>>('nextButton');

	constructor() {
		afterRenderEffect(() => this._next()?.nativeElement.focus({ preventScroll: true }));
	}
}
