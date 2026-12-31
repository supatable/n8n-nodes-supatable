import type { IDataObject } from 'n8n-workflow';

export type WebhookCall = {
	headers?: Record<string, string>;
	/** The bytes a signature covers. */
	rawBody?: string;
	query?: IDataObject;
};

export type WebhookAnswer = {
	/** 0 until the node answers by itself. */
	status: number;
	headers: Record<string, string>;
	body: unknown;
	isSent: boolean;
};

/** The part of an express response that a trigger uses, with everything it was told. */
export function fakeResponse() {
	const answer: WebhookAnswer = { status: 0, headers: {}, body: undefined, isSent: false };
	const finish = (body?: unknown) => {
		if (answer.isSent) throw new Error('The webhook was answered twice.');
		Object.assign(answer, { body, isSent: true, status: answer.status || 200 });
		return response;
	};
	const response = {
		status(code: number) {
			answer.status = code;
			return response;
		},
		setHeader(name: string, value: string) {
			answer.headers[name.toLowerCase()] = value;
			return response;
		},
		writeHead(code: number, headers: Record<string, string> = {}) {
			for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
			return response.status(code);
		},
		send: finish,
		json: finish,
		end: finish,
	};
	return { response, answer };
}
