import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { AuthService } from '../../feature/auth/auth.service';
import { CoinsService } from '../../feature/coins/coins.service';
import { DailyRecord } from '../../feature/chess/chess.interface';
import { DailyService, DayState, RecentDay, todayString } from '../../feature/chess/daily.service';
import { I18nService } from '../../feature/i18n/i18n.service';
import { TPipe } from '../../feature/i18n/t.pipe';
import { SOURCE_URL } from '../../feature/legal/legal.const';
import { DAILY_MINUTES, nextWeekStart, PlanDay, weekPlan } from '../../feature/plan/plan.const';
import { environment } from '../../../environments/environment';

interface Progress {
	days: RecentDay[];
	/** Consecutive days played, won or not. */
	playedStreak: number;
	found: number | null;
}

@Component({
	imports: [IconComponent, RouterLink, TPipe],
	templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
	private readonly _auth = inject(AuthService);
	/** Coins from big achievements, such as completing the World. */
	protected readonly coins = inject(CoinsService).balance;
	private readonly _daily = inject(DailyService);
	private readonly _i18n = inject(I18nService);

	protected readonly sourceUrl = SOURCE_URL;
	protected readonly dailyMinutes = DAILY_MINUTES;
	protected readonly today = todayString();

	/** The current time, known only in the browser, so prerender never bakes in a week or a weekday. */
	private readonly _now = signal<Date | null>(null);
	/** 0 = Sunday. */
	protected readonly weekday = computed(() => this._now()?.getDay() ?? null);
	/** This week's plan, Monday to Sunday; the topics change every week. */
	protected readonly week = computed<PlanDay[] | null>(() => {
		const now = this._now();
		return now ? weekPlan(now) : null;
	});
	/** When the plan changes, e.g. "New tasks on Monday, 21 December (in 6 days)". */
	protected readonly weekUpdate = computed<string | null>(() => {
		const now = this._now();
		if (!now) return null;
		const next = nextWeekStart(now);
		const locale = environment.languages.find((item) => item.code === this._i18n.language())?.htmlLang ?? 'en';
		const date = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(next);
		const days = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
		return this._i18n.t('New tasks on {date}, in {count} day|New tasks on {date}, in {count} days', {
			date,
			count: days,
		});
	});
	/** Today's daily result, read in the browser; null until it is played. */
	private readonly _record = signal<DailyRecord | null>(null);
	protected readonly dailyDone = computed(() => !!this._record());
	/** How today's daily puzzle went, e.g. "Solved"; null until it is played. */
	protected readonly dailyResult = computed<string | null>(() => {
		const record = this._record();
		if (!record) return null;
		return record.won
			? this._i18n.t('Solved')
			: this._i18n.t('{hits} of {target} found', { hits: record.hits, target: record.target });
	});

	protected readonly user = this._auth.user;
	protected readonly ready = computed(() => this.user() !== undefined);
	protected readonly todayPlan = computed<PlanDay | null>(
		() => this.week()?.find((day) => day.day === this.weekday()) ?? null,
	);

	protected readonly progress = computed<Progress | null>(() => {
		if (!this.ready()) return null;
		// Results live in this browser for everyone, signed in or not, so always show the real ones.
		const days = this._daily.recent(this.today, 7);
		return {
			days,
			playedStreak: this._daily.streaks(this.today).participation,
			found: this._daily.averageFound(days),
		};
	});

	constructor() {
		afterNextRender(() => {
			this._now.set(new Date());
			this._record.set(this._daily.get(this.today));
			void this._auth.whenReady();
		});
	}

	protected dayLabel(state: DayState): string {
		switch (state) {
			case 'won':
				return 'solved';
			case 'played':
				return 'played';
			case 'none':
				return 'not played';
			default:
				state satisfies never;
				return '';
		}
	}
}
