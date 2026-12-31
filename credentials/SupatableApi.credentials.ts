import type {
	ICredentialDataDecryptedObject,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { API_BASE_URL, API_VERSION } from '../nodes/Supatable/generated/contract';
import { API_BASE_URLS, isApiAddress } from '../nodes/Supatable/transport/hosts';

/** The HTTP Request node of n8n gives the address as `uri` and has other names for redirects. */
type AnyRequest = IHttpRequestOptions & { uri?: string };

const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:)?\/\//i;

const joined = (base: string, url: string) =>
	ABSOLUTE.test(url) || base === ''
		? url
		: `${base.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;

export class SupatableApi implements ICredentialType {
	name = 'supatableApi';

	displayName = 'Supatable API';

	icon: Icon = {
		light: 'file:../icons/supatable.svg',
		dark: 'file:../icons/supatable.dark.svg',
	};

	documentationUrl = 'https://docs.supatable.co/api';

	properties: INodeProperties[] = [
		{
			displayName:
				'An admin or owner creates the key in the settings of the team in Supatable. A key of a person stops working when that person leaves the team, a key of the team goes on. A key ends after 90 days unless you choose another end, and then the workflows that use it stop.',
			name: 'keyNotice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'e.g. sak_eu_...',
			description:
				'Scopes to choose for the key. To read: schema:read, rows:read, runs:read, usage:read. To write as well: rows:write, rows:delete, webhooks:manage. To run enrichments and change tables as well: runs:write, schema:write. Only for enrichments that send data to a connected app: runs:send. Only to delete fields, tables or workbooks: schema:delete.',
		},
		{
			displayName: 'API Base URL',
			name: 'baseUrl',
			type: 'options',
			options: API_BASE_URLS.map((url) => ({
				name: url === API_BASE_URL ? 'All Regions' : new URL(url).host,
				value: url,
				description: url,
			})),
			default: API_BASE_URL,
			description:
				'Keep the default, which finds the region of the key. An address of one region accepts only keys of that region.',
		},
	];

	/** A function and not a template, so that n8n cannot send the key to any other server. */
	authenticate = async (
		credentials: ICredentialDataDecryptedObject,
		options: AnyRequest,
	): Promise<IHttpRequestOptions> => {
		const address = joined(options.baseURL ?? '', options.url ?? options.uri ?? '');
		if (!isApiAddress(address)) {
			throw new Error(
				'The Supatable API key can only be sent to the Supatable API. Choose one of the addresses under API Base URL.',
			);
		}
		const key = String(credentials.apiKey ?? '').trim();
		return {
			...options,
			disableFollowRedirect: true,
			...(options.uri !== undefined && { followRedirect: false, followAllRedirects: false }),
			headers: { ...options.headers, Authorization: `Bearer ${key}` },
		};
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/me',
			headers: { 'Supatable-Version': API_VERSION },
		},
		rules: [
			{
				type: 'responseCode',
				properties: {
					value: 401,
					message:
						'Supatable does not accept this key. It may be wrong, expired or revoked, its owner may have left the team, or it belongs to another region than the API Base URL.',
				},
			},
		],
	};
}
