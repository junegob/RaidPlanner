declare global {
	namespace App {
		interface Locals {
			/** Hash of the login cookie, or null when this browser has not entered a group yet. */
			session: string | null;
		}
	}
}
export {};
