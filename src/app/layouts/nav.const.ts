import { IconName } from '../components/icon/icon.data';

export interface NavLink {
	label: string;
	path: string;
	icon: IconName;
	/** URL prefixes that mark this link as current; defaults to `path`. */
	matches?: string[];
}

/**
 * Each link opens a hub; every mode page sits under its hub's path, so the prefix match marks it.
 * Library holds the theory lessons, the games and the analysis board. Online gathers playing with people: tournaments, classes and friends.
 */
export const NAV_LINKS: NavLink[] = [
	{ label: 'Library', path: '/library', icon: 'library', matches: ['/library', '/theory'] },
	{ label: 'Practice', path: '/practice', icon: 'play' },
	{ label: 'Online', path: '/online', icon: 'users', matches: ['/online', '/tournament', '/classes', '/class', '/lesson'] },
	{ label: 'World', path: '/world', icon: 'globe' },
];
