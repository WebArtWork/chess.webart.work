import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';

const KEY = 'coins';

/**
 * Coins earned for big achievements, such as completing the whole World. Kept in this browser,
 * apart from the pawns (♟), which are earned by practice and promote the rank.
 */
@Service()
export class CoinsService {
	private readonly _isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
	readonly balance = signal(this._load());

	add(amount: number): void {
		if (!this._isBrowser || amount <= 0) return;
		this.balance.update((value) => value + amount);
		localStorage.setItem(KEY, String(this.balance()));
	}

	private _load(): number {
		if (!this._isBrowser) return 0;
		const value = Number(localStorage.getItem(KEY));
		return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
	}
}
