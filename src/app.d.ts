declare global {
	namespace App {
		interface Locals {
			/** Who the groups belong to: this browser's login, or its account. Null when this browser has not entered a group yet. */
			session: string | null;
			/** The account this browser is logged in to, if any. */
			account: string | null;
		}
	}
}
export {};
