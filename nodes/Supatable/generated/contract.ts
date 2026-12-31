// Generated from integrations/contract/openapi.v1.yaml by "npm run contract:generate". Do not edit.
// A type that ends in "(string & {})" can get new values without a new version of the contract.

export const API_VERSION = '2026-12-24';
export const API_BASE_URL = 'https://api.supatable.co/v1';

export const ERROR_CODES = {
	invalid_json: 400,
	invalid_parameter: 400,
	invalid_cursor: 400,
	idempotency_key_required: 400,
	unsupported_version: 400,
	credential_in_url: 400,
	invalid_credential: 401,
	expired_credential: 401,
	insufficient_credits: 402,
	estimate_exceeded: 402,
	missing_scope: 403,
	role_forbidden: 403,
	credential_kind_forbidden: 403,
	plan_limit_reached: 403,
	assistant_disabled: 403,
	not_found: 404,
	unknown_route: 404,
	method_not_allowed: 405,
	version_conflict: 409,
	schema_conflict: 409,
	unique_conflict: 409,
	idempotency_in_progress: 409,
	idempotency_result_expired: 409,
	enrichment_changed: 409,
	enrichment_already_running: 409,
	concurrent_run_limit: 409,
	run_not_retryable: 409,
	webhook_not_active: 409,
	import_in_progress: 409,
	multiple_matches: 409,
	field_in_use: 409,
	impact_changed: 409,
	run_not_pausable: 409,
	run_not_resumable: 409,
	run_not_undoable: 409,
	version_retired: 410,
	import_results_expired: 410,
	payload_too_large: 413,
	unsupported_media_type: 415,
	validation_failed: 422,
	unknown_field: 422,
	field_not_writable: 422,
	field_not_a_key: 422,
	match_value_missing: 422,
	duplicate_key_in_request: 422,
	match_needs_key: 422,
	idempotency_key_reused: 422,
	view_not_usable: 422,
	link_limit_reached: 422,
	impact_not_confirmed: 422,
	table_too_large: 422,
	multiple_enrichments: 422,
	no_enrichment: 422,
	enrichment_not_runnable: 422,
	estimate_unavailable: 422,
	selection_too_large: 422,
	run_rows_unavailable: 422,
	export_too_large: 422,
	webhook_url_refused: 422,
	rate_limited: 429,
	concurrent_request_limit: 429,
	internal_error: 500,
	region_unavailable: 502,
	temporarily_unavailable: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export const OPERATIONS = {
	getMe: { method: 'GET', path: '/me', scope: null, repeat: 'natural', page: null },
	getUsage: { method: 'GET', path: '/usage', scope: 'usage:read', repeat: 'natural', page: null },
	listWorkbooks: {
		method: 'GET',
		path: '/workbooks',
		scope: 'schema:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	createWorkbook: {
		method: 'POST',
		path: '/workbooks',
		scope: 'schema:write',
		repeat: 'supported',
		page: null,
	},
	getWorkbook: {
		method: 'GET',
		path: '/workbooks/{workbook_id}',
		scope: 'schema:read',
		repeat: 'natural',
		page: null,
	},
	deleteWorkbook: {
		method: 'DELETE',
		path: '/workbooks/{workbook_id}',
		scope: 'schema:delete',
		repeat: 'natural',
		page: null,
	},
	listTables: {
		method: 'GET',
		path: '/tables',
		scope: 'schema:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	createTable: {
		method: 'POST',
		path: '/tables',
		scope: 'schema:write',
		repeat: 'supported',
		page: null,
	},
	getTable: {
		method: 'GET',
		path: '/tables/{table_id}',
		scope: 'schema:read',
		repeat: 'natural',
		page: null,
	},
	updateTable: {
		method: 'PATCH',
		path: '/tables/{table_id}',
		scope: 'schema:write',
		repeat: 'natural',
		page: null,
	},
	deleteTable: {
		method: 'DELETE',
		path: '/tables/{table_id}',
		scope: 'schema:delete',
		repeat: 'natural',
		page: null,
	},
	restoreTable: {
		method: 'POST',
		path: '/tables/{table_id}/restore',
		scope: 'schema:write',
		repeat: 'natural',
		page: null,
	},
	listFields: {
		method: 'GET',
		path: '/tables/{table_id}/fields',
		scope: 'schema:read',
		repeat: 'natural',
		page: null,
	},
	createField: {
		method: 'POST',
		path: '/tables/{table_id}/fields',
		scope: 'schema:write',
		repeat: 'supported',
		page: null,
	},
	updateField: {
		method: 'PATCH',
		path: '/tables/{table_id}/fields/{field_id}',
		scope: 'schema:write',
		repeat: 'supported',
		page: null,
	},
	deleteField: {
		method: 'DELETE',
		path: '/tables/{table_id}/fields/{field_id}',
		scope: 'schema:delete',
		repeat: 'natural',
		page: null,
	},
	listViews: {
		method: 'GET',
		path: '/tables/{table_id}/views',
		scope: 'schema:read',
		repeat: 'natural',
		page: null,
	},
	createView: {
		method: 'POST',
		path: '/tables/{table_id}/views',
		scope: 'schema:write',
		repeat: 'supported',
		page: null,
	},
	getView: {
		method: 'GET',
		path: '/tables/{table_id}/views/{view_id}',
		scope: 'schema:read',
		repeat: 'natural',
		page: null,
	},
	updateView: {
		method: 'PATCH',
		path: '/tables/{table_id}/views/{view_id}',
		scope: 'schema:write',
		repeat: 'natural',
		page: null,
	},
	deleteView: {
		method: 'DELETE',
		path: '/tables/{table_id}/views/{view_id}',
		scope: 'schema:write',
		repeat: 'natural',
		page: null,
	},
	listRows: {
		method: 'GET',
		path: '/tables/{table_id}/rows',
		scope: 'rows:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	createRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows',
		scope: 'rows:write',
		repeat: 'supported',
		page: null,
	},
	updateRows: {
		method: 'PATCH',
		path: '/tables/{table_id}/rows',
		scope: 'rows:write',
		repeat: 'supported',
		page: null,
	},
	queryRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/query',
		scope: 'rows:read',
		repeat: 'natural',
		page: { in: 'body', maximum: 100 },
	},
	countRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/count',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	upsertRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/upsert',
		scope: 'rows:write',
		repeat: 'supported',
		page: null,
	},
	deleteRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/delete',
		scope: 'rows:delete',
		repeat: 'supported',
		page: null,
	},
	listDeletedRows: {
		method: 'GET',
		path: '/tables/{table_id}/rows/deleted',
		scope: 'rows:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	restoreRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/restore',
		scope: 'rows:write',
		repeat: 'natural',
		page: null,
	},
	exportRows: {
		method: 'POST',
		path: '/tables/{table_id}/rows/export',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	getRow: {
		method: 'GET',
		path: '/tables/{table_id}/rows/{row_id}',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	updateRow: {
		method: 'PATCH',
		path: '/tables/{table_id}/rows/{row_id}',
		scope: 'rows:write',
		repeat: 'supported',
		page: null,
	},
	replaceRow: {
		method: 'PUT',
		path: '/tables/{table_id}/rows/{row_id}',
		scope: 'rows:write',
		repeat: 'supported',
		page: null,
	},
	deleteRow: {
		method: 'DELETE',
		path: '/tables/{table_id}/rows/{row_id}',
		scope: 'rows:delete',
		repeat: 'natural',
		page: null,
	},
	listLinks: {
		method: 'GET',
		path: '/tables/{table_id}/rows/{row_id}/links/{field_id}',
		scope: 'rows:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	changeLinks: {
		method: 'POST',
		path: '/tables/{table_id}/rows/{row_id}/links/{field_id}',
		scope: 'rows:write',
		repeat: 'natural',
		page: null,
	},
	createImport: {
		method: 'POST',
		path: '/tables/{table_id}/imports',
		scope: 'rows:write',
		repeat: 'required',
		page: null,
	},
	queryCellStates: {
		method: 'POST',
		path: '/tables/{table_id}/cell-states/query',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	getCellSource: {
		method: 'GET',
		path: '/tables/{table_id}/rows/{row_id}/cells/{field_id}/source',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	listEnrichments: {
		method: 'GET',
		path: '/tables/{table_id}/enrichments',
		scope: 'runs:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	estimateRun: {
		method: 'POST',
		path: '/tables/{table_id}/runs/estimate',
		scope: 'runs:read',
		repeat: 'natural',
		page: null,
	},
	startRun: {
		method: 'POST',
		path: '/tables/{table_id}/runs',
		scope: 'runs:write',
		repeat: 'required',
		page: null,
	},
	getImport: {
		method: 'GET',
		path: '/imports/{import_id}',
		scope: 'rows:read',
		repeat: 'natural',
		page: null,
	},
	listImportRows: {
		method: 'GET',
		path: '/imports/{import_id}/rows',
		scope: 'rows:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	cancelImport: {
		method: 'POST',
		path: '/imports/{import_id}/cancel',
		scope: 'rows:write',
		repeat: 'natural',
		page: null,
	},
	listRuns: {
		method: 'GET',
		path: '/runs',
		scope: 'runs:read',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	getRun: {
		method: 'GET',
		path: '/runs/{run_id}',
		scope: 'runs:read',
		repeat: 'natural',
		page: null,
	},
	cancelRun: {
		method: 'POST',
		path: '/runs/{run_id}/cancel',
		scope: 'runs:write',
		repeat: 'natural',
		page: null,
	},
	pauseRun: {
		method: 'POST',
		path: '/runs/{run_id}/pause',
		scope: 'runs:write',
		repeat: 'natural',
		page: null,
	},
	resumeRun: {
		method: 'POST',
		path: '/runs/{run_id}/resume',
		scope: 'runs:write',
		repeat: 'natural',
		page: null,
	},
	undoRun: {
		method: 'POST',
		path: '/runs/{run_id}/undo',
		scope: 'runs:write',
		repeat: 'natural',
		page: null,
	},
	retryRun: {
		method: 'POST',
		path: '/runs/{run_id}/retry',
		scope: 'runs:write',
		repeat: 'required',
		page: null,
	},
	estimateRetry: {
		method: 'POST',
		path: '/runs/{run_id}/retry/estimate',
		scope: 'runs:read',
		repeat: 'natural',
		page: null,
	},
	listWebhooks: {
		method: 'GET',
		path: '/webhooks',
		scope: 'webhooks:manage',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	createWebhook: {
		method: 'POST',
		path: '/webhooks',
		scope: 'webhooks:manage',
		repeat: 'supported',
		page: null,
	},
	getWebhook: {
		method: 'GET',
		path: '/webhooks/{webhook_id}',
		scope: 'webhooks:manage',
		repeat: 'natural',
		page: null,
	},
	updateWebhook: {
		method: 'PATCH',
		path: '/webhooks/{webhook_id}',
		scope: 'webhooks:manage',
		repeat: 'natural',
		page: null,
	},
	deleteWebhook: {
		method: 'DELETE',
		path: '/webhooks/{webhook_id}',
		scope: 'webhooks:manage',
		repeat: 'natural',
		page: null,
	},
	rotateWebhookSecret: {
		method: 'POST',
		path: '/webhooks/{webhook_id}/rotate-secret',
		scope: 'webhooks:manage',
		repeat: 'supported',
		page: null,
	},
	testWebhook: {
		method: 'POST',
		path: '/webhooks/{webhook_id}/test',
		scope: 'webhooks:manage',
		repeat: 'none',
		page: null,
	},
	listWebhookDeliveries: {
		method: 'GET',
		path: '/webhooks/{webhook_id}/deliveries',
		scope: 'webhooks:manage',
		repeat: 'natural',
		page: { in: 'query', maximum: 100 },
	},
	replayWebhookDelivery: {
		method: 'POST',
		path: '/webhooks/{webhook_id}/deliveries/{delivery_id}/replay',
		scope: 'webhooks:manage',
		repeat: 'none',
		page: null,
	},
} as const;

export type OperationId = keyof typeof OPERATIONS;

export type Problem = {
	type: string;
	title: string;
	status: number;
	detail?: string;
	instance?: string;
	code: string;
	request_id: string;
	retryable: boolean;
	errors?: ProblemError[];
	meter?: 'operations' | 'ai_credits' | 'data_credits' | (string & {});
	limit?: {
		name: string;
		maximum: number;
		current?: number;
	};
	required_scope?: string;
	current_version?: number;
	impact?: FieldDeleteImpact | TableDeleteImpact | WorkbookDeleteImpact;
	impact_token?: string;
};

export type ProblemError = {
	code: string;
	pointer?: string;
	parameter?: string;
	detail: string;
	field_id?: string;
	row_id?: string;
};

export type Me = {
	team: {
		id: string;
		name: string;
		slug: string;
		region: string;
		plan: string;
		console_url: string;
	};
	user: {
		id: string;
		name: string;
		email: string | null;
	} | null;
	role: string;
	credential: {
		kind: 'api_key' | 'integration' | 'first_party';
		id: string;
		name: string;
		owner: 'person' | 'team';
		scopes: Scope[];
		expires_at: string | null;
	};
	api_version: string;
	limits: Limits;
	allowed_actions: string[];
	app: AppInfo | null;
};

export type AppInfo = {
	account_deletion_url: string;
	support_url: string;
	assistant: {
		available: boolean;
		data_processors: {
			name: string;
			purpose: string;
		}[];
	};
};

export type Limits = {
	rows_per_page: number;
	rows_per_write: number;
	rows_per_delete: number;
	rows_per_run: number;
	rows_per_export: number;
	rows_per_import?: number;
	request_bytes: number;
	requests_per_minute: number;
	concurrent_requests: number;
	write_requests_per_minute: number;
	run_requests_per_minute: number;
	schema_requests_per_minute: number;
	export_requests_per_minute: number;
	webhooks: number;
	api_keys: number;
	assistant_requests_per_minute?: number;
	concurrent_runs: number;
	imports_at_once?: number;
};

export const ScopeValues = [
	'rows:read',
	'rows:write',
	'rows:delete',
	'schema:read',
	'schema:write',
	'schema:delete',
	'runs:read',
	'runs:write',
	'runs:send',
	'webhooks:manage',
	'usage:read',
	'notifications:read',
	'notifications:write',
	'devices:write',
	'assistant:use',
] as const;
export type Scope = (typeof ScopeValues)[number] | (string & {});

export type Usage = {
	plan: string;
	meters: {
		operations: Meter;
		ai_credits: Meter;
		data_credits: Meter;
	};
	rows: Allowance;
	concurrent_runs: Allowance;
};

export type Meter = {
	used: number;
	limit: number;
	remaining: number;
	metered: boolean;
	resets_at: string | null;
	daily: DailyMeter | null;
};

export type DailyMeter = {
	used: number;
	limit: number;
	remaining: number;
	resets_at: string;
};

export type Allowance = {
	used: number;
	limit: number;
};

export type Workbook = {
	id: string;
	name: string;
	description: string | null;
	pinned: boolean;
	updated_at: string;
	tables: {
		id: string;
		name: string;
		row_count: number;
	}[];
};

export type WorkbookList = {
	data: Workbook[];
	has_more: boolean;
	next_cursor: string | null;
};

export type WorkbookCreate = {
	name: string;
	description?: string;
};

export type TableSummary = {
	id: string;
	name: string;
	description: string | null;
	workbook_ids: string[];
	default_branch_id: string;
	created_at: string;
	updated_at: string;
	fields?: Field[];
	views?: View[];
};

export type TableList = {
	data: TableSummary[];
	has_more: boolean;
	next_cursor: string | null;
};

export type Table = TableSummary & {
	branch_id: string;
	branches: {
		id: string;
		name: string;
		is_default: boolean;
	}[];
	branches_truncated: boolean;
	title_field_id: string | null;
	schema_version: number;
	new_row_status: 'active' | 'staging';
};

export type TableCreate = {
	name: string;
	description?: string;
	workbook_id?: string;
	fields?: FieldCreateWithKey[];
};

export type TableUpdate = {
	name?: string;
	description?: string | null;
};

export const FieldTypeValues = [
	'text',
	'url',
	'number',
	'boolean',
	'date',
	'datetime',
	'select',
	'multi_select',
	'relation',
	'lookup',
	'rollup',
	'formula',
	'json',
	'file',
] as const;
export type FieldType = (typeof FieldTypeValues)[number] | (string & {});

export const WritableFieldTypeValues = [
	'text',
	'url',
	'number',
	'boolean',
	'date',
	'datetime',
	'select',
	'multi_select',
] as const;
export type WritableFieldType = (typeof WritableFieldTypeValues)[number];

export const CreatableFieldTypeValues = [
	'text',
	'url',
	'number',
	'boolean',
	'date',
	'datetime',
	'select',
	'multi_select',
	'relation',
] as const;
export type CreatableFieldType = (typeof CreatableFieldTypeValues)[number];

export const ColorValues = [
	'slate',
	'blue',
	'cyan',
	'teal',
	'green',
	'amber',
	'orange',
	'red',
	'pink',
	'purple',
] as const;
export type Color = (typeof ColorValues)[number] | (string & {});

export type Choice = {
	id: string;
	label: string;
	color:
		| 'slate'
		| 'blue'
		| 'cyan'
		| 'teal'
		| 'green'
		| 'amber'
		| 'orange'
		| 'red'
		| 'pink'
		| 'purple'
		| null;
};

export type Field = {
	id: string;
	name: string;
	type: FieldType;
	description: string | null;
	required: boolean;
	writable: boolean;
	filterable: boolean;
	filter_ops: FilterOp[];
	sortable: boolean;
	is_key: boolean;
	choices: Choice[];
	allow_new_choices: boolean;
	validation: FieldValidation | null;
	link: FieldLink | null;
};

export type FieldLink = {
	table_id: string;
	branch_id: string;
	field_id: string;
	multiple: boolean;
};

export type FieldLinkCreate = {
	table_id: string;
	branch_id?: string;
	inverse_name?: FieldName;
	multiple?: boolean;
	inverse_multiple?: boolean;
};

export type FieldValidation = {
	min?: number;
	max?: number;
	pattern?: string;
};

export type FieldList = {
	data: Field[];
	schema_version: number;
	branch_id: string;
};

export type ChoiceInput = {
	label: string;
	color?: Color | null;
};

export type FieldName = string;

export type FieldCreate = {
	name: FieldName;
	type: CreatableFieldType;
	description?: string;
	required?: boolean;
	choices?: ChoiceInput[];
	allow_new_choices?: boolean;
	validation?: FieldValidation;
	link?: FieldLinkCreate;
};

export type FieldCreateWithKey = {
	name: FieldName;
	type: WritableFieldType;
	description?: string;
	required?: boolean;
	is_key?: boolean;
	choices?: ChoiceInput[];
	allow_new_choices?: boolean;
	validation?: FieldValidation;
};

export type FieldUpdate = {
	name?: FieldName;
	description?: string | null;
	required?: boolean;
	choices?: {
		id?: string;
		label?: string;
		color?: Color | null;
	}[];
	allow_new_choices?: boolean;
	validation?: FieldValidation | null;
	if_schema_version?: number;
};

export type View = {
	id: string;
	name: string;
	type: 'grid' | 'board' | 'chart' | (string & {});
	revision: number;
	filter: Filter | null;
	sort: Sort[];
	search: string | null;
	statuses: RowStatus[];
	field_ids: string[];
	usable: boolean;
	problem: string | null;
};

export type ViewList = {
	data: View[];
};

export type ViewCreate = {
	name: ViewName;
	filter?: ViewFilter;
	sort?: ViewSort;
	search?: ViewSearch;
	statuses?: ViewStatuses;
	field_ids?: ViewFieldIds;
};

export type ViewUpdate = {
	name?: ViewName;
	filter?: ViewFilter;
	sort?: ViewSort;
	search?: ViewSearch;
	statuses?: ViewStatuses;
	field_ids?: ViewFieldIds;
	if_revision?: number;
};

export type ViewName = string;

export type ViewFilter = Filter | null;

export type ViewSort = Sort[];

export type ViewSearch = string | null;

export type ViewStatuses = RowStatus[];

export type ViewFieldIds = string[];

export const RowStatusValues = ['active', 'staging', 'rejected', 'archived'] as const;
export type RowStatus = (typeof RowStatusValues)[number];

export type CellValue =
	| string
	| number
	| boolean
	| (string | number | boolean | Record<string, unknown> | unknown[] | null)[]
	| Record<string, unknown>
	| null;

export type WriteValue = string | number | boolean | string[] | null;

export type CellMap = {
	[key: string]: CellValue;
};

export type WriteMap = {
	[key: string]: WriteValue;
};

export type Row = {
	id: string;
	table_id: string;
	branch_id: string;
	status: RowStatus;
	version: number;
	created_at: string;
	updated_at: string;
	source: 'manual' | 'api' | 'import' | 'run' | 'other' | (string & {});
	fields: CellMap;
	cell_states?: {
		[key: string]: CellState;
	};
	links?: {
		[key: string]: CellLinks;
	};
};

export type CellLinks = {
	row_ids: string[];
	total: number;
};

export type DeletedRow = Row & {
	deleted_at: string;
	purge_at: string | null;
	deleted_by_me: boolean;
};

export type DeletedRowList = {
	data: DeletedRow[];
	has_more: boolean;
	next_cursor: string | null;
};

export type RowList = {
	data: Row[];
	has_more: boolean;
	next_cursor: string | null;
};

export type ExportEnd = {
	type: 'end';
	rows: number;
};

export type RowInput = {
	fields: WriteMap;
	status?: RowStatus;
};

export type RowsCreate = {
	rows: RowInput[];
	typecast?: Typecast;
};

export type RowChange = {
	fields?: WriteMap;
	status?: RowStatus;
	if_version?: number;
	typecast?: Typecast;
};

export type RowsUpdate = {
	rows: {
		id: string;
		fields?: WriteMap;
		status?: RowStatus;
		if_version?: number;
	}[];
	typecast?: Typecast;
};

export type RowReplace = {
	fields: WriteMap;
	if_version?: number;
	typecast?: Typecast;
};

export type RowsUpsert = {
	match_on?: string[];
	rows: {
		id?: string;
		fields: WriteMap;
		status_if_created?: RowStatus;
	}[];
	typecast?: Typecast;
};

export type Typecast = boolean;

export type RowWriteResult = {
	row_id: string;
	operation: 'created' | 'updated' | 'unchanged';
	status: RowStatus;
	version: number;
	row: Row | null;
	converted_field_ids: string[];
};

export type WriteResult = RowWriteResult & {
	index: number;
};

export type WriteResults = {
	data: WriteResult[];
};

export type RowsDelete = {
	row_ids: string[];
	if_versions?: {
		[key: string]: number;
	};
};

export type RowsDeleteResult = {
	deleted: string[];
	failed: {
		id: string;
		code: 'not_found' | 'version_conflict' | (string & {});
	}[];
};

export type RowsRestore = {
	row_ids: string[];
};

export type RowsRestoreResult = {
	restored: string[];
	failed: {
		id: string;
		code: 'not_found' | 'unique_conflict' | 'validation_failed' | (string & {});
	}[];
};

export type LinksChange = unknown;

export type LinkRowIds = string[];

export type LinksChangeResult = {
	row_id: string;
	version: number;
	added: string[] | null;
	removed: string[] | null;
	total: number | null;
};

export type LinkedRow = {
	row_id: string;
	title: string | null;
};

export type LinkedRowList = {
	data: LinkedRow[];
	total: number;
	has_more: boolean;
	next_cursor: string | null;
};

export type NamedObject = {
	id: string;
	name: string;
};

export type FieldDeleteImpact = {
	cells_with_value: number;
	used_by: {
		type: 'enrichment' | 'view' | 'rollup' | 'review' | 'webhook' | (string & {});
		id: string;
		name: string;
	}[];
	restorable: 'console' | null | (string & {});
};

export type TableDeleteImpact = {
	rows: number;
	branches: number;
	linked_tables: NamedObject[];
	enrichments: NamedObject[];
	webhooks: NamedObject[];
	active_runs: number;
	restorable_until: string;
};

export type WorkbookDeleteImpact = {
	tables_deleted: NamedObject[];
	tables_kept: NamedObject[];
	reports: NamedObject[];
	rows: number | null;
	active_runs: number | null;
	restorable_until: string;
	workbook_restorable: boolean;
};

export type FieldDeleteResult = {
	deleted: boolean;
	impact: FieldDeleteImpact;
	impact_token: ImpactToken;
};

export type TableDeleteResult = {
	deleted: boolean;
	impact: TableDeleteImpact;
	impact_token: ImpactToken;
};

export type WorkbookDeleteResult = {
	deleted: boolean;
	impact: WorkbookDeleteImpact;
	impact_token: ImpactToken;
};

export type ImpactToken = string | null;

export type ImportCreate = {
	mode?: 'create' | 'upsert';
	match_on?: string[];
	typecast?: Typecast;
	rows: ImportRowInput[];
};

export type ImportRowInput = {
	fields: WriteMap;
	status?: RowStatus;
};

export const ImportStatusValues = [
	'queued',
	'running',
	'completed',
	'completed_with_errors',
	'failed',
	'cancelled',
] as const;
export type ImportStatus = (typeof ImportStatusValues)[number] | (string & {});

export type Import = {
	id: string;
	table_id: string;
	branch_id: string;
	mode: 'create' | 'upsert';
	status: ImportStatus;
	rows_total: number;
	rows_processed: number;
	created: number;
	updated: number;
	unchanged: number;
	failed: number;
	failure_reason: string | null;
	created_at: string;
	started_at: string | null;
	completed_at: string | null;
	results_until: string | null;
	poll_after_seconds: number | null;
};

export type ImportRowResult = {
	index: number;
	outcome: 'created' | 'updated' | 'unchanged' | 'failed' | (string & {});
	row_id: string | null;
	errors: ProblemError[];
};

export type ImportRowList = {
	data: ImportRowResult[];
	has_more: boolean;
	next_cursor: string | null;
};

export type ImportCancelResult = {
	cancellation: 'requested' | 'already_final' | (string & {});
	import: Import;
};

export const FilterOpValues = [
	'contains',
	'not_contains',
	'eq',
	'neq',
	'starts',
	'not_starts',
	'ends',
	'gt',
	'gte',
	'lt',
	'lte',
	'between',
	'before',
	'after',
	'on_or_before',
	'on_or_after',
	'true',
	'false',
	'any',
	'none',
	'has_any',
	'has_all',
	'has_none',
	'empty',
	'not_empty',
] as const;
export type FilterOp = (typeof FilterOpValues)[number];

export type FilterRule = {
	field: string;
	op: FilterOp;
	value?: string | number | string[] | null;
	value2?: string | number | null;
};

export type FilterGroup = {
	mode: FilterMode;
	rules: FilterRule[];
};

export const FilterModeValues = ['all', 'any'] as const;
export type FilterMode = (typeof FilterModeValues)[number];

export type Filter = {
	mode: FilterMode;
	rules: (FilterRule | FilterGroup)[];
};

export type Sort = {
	field: string;
	direction: 'asc' | 'desc';
};

export type RowSelection = {
	view_id?: string;
	filter?: Filter;
	search?: string;
	statuses?: RowStatus[];
	run?: RunRowsFilter;
};

export type RunRowsFilter = {
	id: string;
	rows?: 'all' | 'failed';
};

export type RowQuery = {
	view_id?: string;
	row_ids?: string[];
	run?: RunRowsFilter;
	filter?: Filter;
	search?: string;
	statuses?: RowStatus[];
	sort?: Sort[];
	updated_since?: string;
	fields?: string[];
	limit?: number;
	cursor?: string;
};

export type RowCount = {
	count: number | null;
	reason: 'timeout' | 'unavailable' | null;
};

export type RowExport = {
	format: 'csv' | 'ndjson';
	view_id?: string;
	row_ids?: string[];
	run?: RunRowsFilter;
	filter?: Filter;
	search?: string;
	statuses?: RowStatus[];
	sort?: Sort[];
	fields?: string[];
	csv_mode?: 'spreadsheet_safe' | 'raw';
};

export type CellState = {
	status: CellStatus;
	stale: boolean;
	reason:
		| 'missing_input'
		| 'invalid_input'
		| 'upstream_failed'
		| 'upstream_waiting_for_review'
		| 'condition_false'
		| 'budget_spent'
		| 'outcome_unknown'
		| 'manual_node_not_approved'
		| 'quota_exceeded'
		| null
		| (string & {});
	written_at: string | null;
	enrichment_id: string | null;
	source?: CellSource;
};

export const CellStatusValues = [
	'queued',
	'running',
	'paused',
	'done',
	'no_data',
	'needs_review',
	'out_of_credits',
	'error',
	'skipped',
	'manual',
	'empty',
] as const;
export type CellStatus = (typeof CellStatusValues)[number] | (string & {});

export type CellStateQuery = {
	row_ids: string[];
	fields?: string[];
	include?: 'source'[];
};

export type CellStateList = {
	data: {
		row_id: string;
		cell_states: {
			[key: string]: CellState;
		};
	}[];
};

export type CellSource = {
	enrichment: {
		id: string;
		name: string;
	} | null;
	sources: {
		id: string;
		label: string;
	}[];
	rule: string | null;
	written_at: string | null;
};

export type Enrichment = {
	id: string;
	name: string;
	starts_from: 'rows' | 'nothing' | (string & {});
	input_field_ids: string[];
	output_field_ids: string[];
	sources: string[];
	sends_to: string[];
	runnable: boolean;
	problem: string | null;
};

export type EnrichmentList = {
	data: Enrichment[];
	has_more: boolean;
	next_cursor: string | null;
};

export type RunEstimateRequest = {
	enrichment_id?: string;
	field_ids?: string[];
	row_count?: number;
	row_ids?: string[];
	selection?: RowSelection;
	write_mode?: 'saved' | 'fill_empty' | 'overwrite' | 'review_first';
};

export type RunEstimate = {
	enrichment_id: string;
	field_ids: string[];
	sends_to: string[];
	row_count: number | null;
	row_count_reason: string | null;
	meters: {
		operations: MeterEstimate;
		ai_credits: MeterEstimate;
		data_credits: MeterEstimate;
	};
	fits: boolean | null;
	mapping_revision: string;
};

export type MeterEstimate = {
	amount: number | null;
	fixed_amount: number | null;
	own_key: boolean;
	remaining: number | null;
	reason: string | null;
};

export type RunStart = {
	enrichment_id?: string;
	field_ids?: string[];
	row_ids?: string[];
	selection?: RowSelection;
	write_mode?: 'saved' | 'fill_empty' | 'overwrite' | 'review_first';
	mapping_revision?: string;
	max_estimate?: MaxEstimate;
};

export const RunStatusValues = [
	'queued',
	'running',
	'paused',
	'completed',
	'completed_with_errors',
	'failed',
	'cancelled',
	'expired',
] as const;
export type RunStatus = (typeof RunStatusValues)[number] | (string & {});

export type Run = {
	id: string;
	status: RunStatus;
	status_reason:
		| 'quota_exceeded'
		| 'row_limit_reached'
		| 'run_timeout'
		| 'rate_limit_pacing'
		| 'cancel_requested'
		| 'outcome_unknown'
		| 'stalled'
		| 'api_error'
		| 'auth_error'
		| 'step_failed'
		| 'execution_error'
		| 'enrichment_disabled'
		| null
		| (string & {});
	status_message: string | null;
	trigger: 'enrichment' | 'manual' | 'schedule' | 'event' | 'webhook' | (string & {});
	started_by_me: boolean;
	enrichment_id: string;
	enrichment_name: string;
	table_id: string | null;
	branch_id: string | null;
	field_ids: string[];
	rows_total: number | null;
	rows_processed: number;
	error_count: number;
	created_at: string;
	started_at: string | null;
	completed_at: string | null;
	progress_at: string | null;
	pause_requested_at: string | null;
	pause_expires_at: string | null;
	poll_after_seconds: number | null;
};

export type RunList = {
	data: Run[];
	has_more: boolean;
	next_cursor: string | null;
};

export type RunCancelResult = {
	cancellation: 'cancelled' | 'requested' | 'already_final' | 'unknown' | (string & {});
	run: Run;
};

export type RunPauseResult = {
	pause: 'requested' | 'already_requested' | 'already_paused' | 'already_final' | (string & {});
	run: Run;
};

export type RunResumeResult = {
	resume: 'started' | 'already_running' | (string & {});
	run: Run;
};

export type RunUndoResult = {
	restored: number;
	already_restored: number;
	skipped_changed: number;
	missing: number;
	complete: boolean;
};

export type RunRetry = {
	rows?: 'failed' | 'all';
	max_estimate?: MaxEstimate;
};

export type RunRetryEstimateRequest = {
	rows?: 'failed' | 'all';
};

export type MaxEstimate = {
	operations?: number;
	ai_credits?: number;
	data_credits?: number;
};

export const WebhookEventTypeValues = [
	'row.created',
	'row.updated',
	'row.status_changed',
	'row.deleted',
	'run.started',
	'run.completed',
	'run.completed_with_errors',
	'run.failed',
	'run.cancelled',
	'run.expired',
	'webhook.test',
] as const;
export type WebhookEventType = (typeof WebhookEventTypeValues)[number] | (string & {});

export const WebhookSubscriptionValues = [
	'row.created',
	'row.updated',
	'row.status_changed',
	'row.deleted',
	'run.started',
	'run.completed',
	'run.completed_with_errors',
	'run.failed',
	'run.cancelled',
	'run.expired',
] as const;
export type WebhookSubscription = (typeof WebhookSubscriptionValues)[number] | (string & {});

export type Webhook = {
	id: string;
	url: string | null;
	url_host: string;
	url_fingerprint: string;
	description: string | null;
	event_types: WebhookSubscription[];
	table_id: string | null;
	branch_id: string | null;
	field_ids: string[];
	statuses: RowStatus[];
	enrichment_ids: string[];
	exclude_sources: EventSource[];
	state: 'active' | 'paused' | 'disabled' | (string & {});
	disabled_reason:
		| 'delivery_failures'
		| 'receiver_gone'
		| 'access_lost'
		| 'plan_limit'
		| null
		| (string & {});
	secret_last_four: string;
	has_delivery_token: boolean;
	created_at: string;
	updated_at: string;
};

export type WebhookWithSecret = Webhook & {
	secret: string | null;
};

export type WebhookList = {
	data: Webhook[];
	has_more: boolean;
	next_cursor: string | null;
};

export type WebhookCreate = {
	url: string;
	description?: string | null;
	event_types: WebhookSubscription[];
	table_id?: string | null;
	branch_id?: string | null;
	field_ids?: string[];
	statuses?: RowStatus[];
	enrichment_ids?: string[];
	exclude_sources?: EventSource[];
	delivery_token?: string;
};

export type WebhookUpdate = {
	url?: string;
	description?: string | null;
	event_types?: WebhookSubscription[];
	table_id?: string | null;
	branch_id?: string | null;
	field_ids?: string[];
	statuses?: RowStatus[];
	enrichment_ids?: string[];
	exclude_sources?: EventSource[];
	delivery_token?: string | null;
	state?: 'active' | 'paused';
};

export type WebhookSecretRotate = {
	overlap_hours?: number;
};

export type WebhookDelivery = {
	id: string;
	event_id: string;
	event_type: WebhookEventType;
	state: 'pending' | 'delivered' | 'failed' | (string & {});
	attempts: number;
	last_status_code: number | null;
	last_error: string | null;
	next_attempt_at: string | null;
	created_at: string;
	delivered_at: string | null;
};

export type WebhookDeliveryList = {
	data: WebhookDelivery[];
	has_more: boolean;
	next_cursor: string | null;
};

export const EventSourceValues = ['user_or_api', 'run'] as const;
export type EventSource = (typeof EventSourceValues)[number] | (string & {});

export type RowEvent = {
	id: string;
	type: 'row.created' | 'row.updated' | 'row.status_changed' | 'row.deleted';
	timestamp: string;
	team_id: string;
	data: {
		table_id: string;
		branch_id: string;
		rows: RowEventItem[];
	};
};

export type RowEventItem = {
	row_id: string;
	occurred_at: string;
	source: EventSource;
	run_id: string | null;
	changed_field_ids?: string[];
	changed_fields_complete?: boolean;
	old_status?: RowStatus;
	new_status?: RowStatus;
};

export type RunEvent = {
	id: string;
	type:
		| 'run.started'
		| 'run.completed'
		| 'run.completed_with_errors'
		| 'run.failed'
		| 'run.cancelled'
		| 'run.expired';
	timestamp: string;
	team_id: string;
	data: {
		run_id: string;
		status: RunStatus;
		enrichment_id: string;
		table_id: string | null;
	};
};

export type TestEvent = {
	id: string;
	type: 'webhook.test';
	timestamp: string;
	team_id: string;
	data: {
		webhook_id: string;
	};
};
