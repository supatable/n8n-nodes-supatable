import { API_BASE_URL } from '../generated/contract';

/**
 * The only addresses that ever get a key. `https://<region>.api.supatable.co/v1` joins the list when
 * that region opens. A test compares it with the servers of the contract.
 */
export const API_BASE_URLS: readonly string[] = [API_BASE_URL];

/** True when the address, with everything a URL can hide resolved, is below one of ours. */
export function isApiAddress(address: string): boolean {
	let href: string;
	try {
		href = new URL(address).href;
	} catch {
		return false;
	}
	return API_BASE_URLS.some((base) => href.startsWith(`${base}/`));
}
