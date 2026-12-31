# n8n-nodes-supatable

This is an n8n community node for [Supatable](https://supatable.co). Supatable keeps data in tables and fills them with enrichments. With this package an n8n workflow can read and change rows, start enrichments and react when rows or runs change.

[Installation](#installation) | [Compatibility](#compatibility) | [Credentials](#credentials) | [Operations](#operations) | [Triggers](#triggers) | [Working with rows](#working-with-rows) | [Imports](#imports) | [Deleting](#deleting) | [Enrichment runs](#enrichment-runs) | [Limits](#limits) | [What it cannot do yet](#what-it-cannot-do-yet) | [Repeated delivery](#repeated-delivery) | [Loops](#loops) | [Errors](#errors) | [Example workflows](#example-workflows) | [Why the node is programmatic](#why-the-node-is-programmatic) | [Development](#development)

## Installation

### n8n Cloud

n8n Cloud installs only community nodes that n8n has verified. When this node is verified:

1. Open the nodes panel in a workflow and search for **Supatable**.
2. Select **Install**.

### Self-hosted n8n

An owner or admin of the instance installs the package from the nodes panel, or via **Instance settings > Community nodes**:

1. Open **Instance settings > Community nodes** and select **Install**.
2. Enter `n8n-nodes-supatable` and select **Install**.

With queue mode, or when you install by hand, run this on the main instance and on every worker, then restart n8n:

```sh
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install n8n-nodes-supatable
```

Until n8n has verified the package, n8n 3 also needs `N8N_UNVERIFIED_PACKAGES_ENABLED=true`.

See also the [n8n guide to community nodes](https://docs.n8n.io/integrations/community-nodes/installation-and-management).

## Compatibility

- Tested with **n8n 3.7.6** (the version verified by `n8n-runtime`).
- Uses `n8nNodesApiVersion: 1` and Node.js 22.23 or 24.x.
- On n8n versions before 2.35.0, set `WEBHOOK_URL` instead of `N8N_WEBHOOK_URL` for **Supatable Trigger**.

## Credentials

The node uses an API key of Supatable.

1. In Supatable, open **Settings > API keys**. Only an owner or admin of the team can create a key.
2. Create a key with one of the scope sets below. Supatable shows the key once.
3. In n8n, create a credential of the type **Supatable API** and paste the key.
4. Keep **API Base URL** as it is. It finds the region of the key.

| Set | Scopes | What works |
|-|-|-|
| Read | `schema:read`, `rows:read`, `runs:read`, `usage:read` | Every Get, Get Many, Count and Estimate, and Supatable Polling Trigger |
| Write | Read, and `rows:write`, `rows:delete`, `webhooks:manage` | Also create, change, link, import, delete and restore rows, and Supatable Trigger |
| Full | Write, and `runs:write`, `schema:write` | Also start, retry, pause, resume, undo and cancel runs, create or change workbooks, tables, fields and views, delete views and restore tables |

Choose the smallest set that is enough for your workflows. The lists of tables, views and fields in the node need `schema:read`.

Two scopes are in none of these sets. Give each to a key of its own that only the workflows use that need it.

- `runs:send`, together with `runs:write`: enrichments that send data to a connected app, such as HubSpot. What was sent cannot be taken back.
- `schema:delete`: Field: Delete, Table: Delete and Workbook: Delete, which delete data.

A key belongs to a person or to the team. A key of a person stops working when that person leaves the team, a key of the team goes on. A key ends after 90 days unless you chose another end. Workflows that use it stop then, so note the date and replace the key in the credential in time.

The credential sends the key only to the Supatable API.

## Operations

| Resource | Operation | Scope | What it does |
|-|-|-|-|
| Enrichment | Get Many | `runs:read` | Lists the enrichments of a table |
| Field | Create | `schema:write` | Adds a field to a table, also one that links rows |
| Field | Delete | `schema:delete` | Deletes a field with its values |
| Field | Update | `schema:write` | Changes the name, the rules or the choices of a field |
| Import | Cancel | `rows:write` | Stops an import. The rows that it has written stay |
| Import | Get | `rows:read` or `rows:write` | Gets the state and the counts of an import |
| Import | Get Results | `rows:read` or `rows:write` | Lists the rows of an import that failed, or all of them |
| Import | Start | `rows:write` | Writes many rows in the background |
| Row | Change Links | `rows:write` | Links a row to rows of another table, or removes links |
| Row | Count | `rows:read` | Counts the rows that match a filter |
| Row | Create | `rows:write` | Creates a row for each item |
| Row | Create or Update | `rows:write` | Updates the row with the same values in up to 3 fields, or creates it |
| Row | Delete | `rows:delete` | Deletes a row for each item |
| Row | Get | `rows:read` | Gets one row by its ID |
| Row | Get Links | `rows:read` | Lists the rows that a field of a row links |
| Row | Get Many | `rows:read` | Gets rows by filter, view or search |
| Row | Get Many Deleted | `rows:read` | Lists deleted rows |
| Row | Restore | `rows:write` | Brings a deleted row back for each item |
| Row | Update | `rows:write` | Updates rows by their ID or by the values of fields |
| Run | Cancel | `runs:write` | Stops a run |
| Run | Estimate | `runs:read` | Says what a run would cost and which connected apps it sends to, without starting it |
| Run | Get | `runs:read` | Gets the state of one run |
| Run | Get Many | `runs:read` | Lists runs |
| Run | Pause | `runs:write` | Stops a run for now |
| Run | Resume | `runs:write` | Lets a paused run go on |
| Run | Retry | `runs:write` | Repeats a run for its failed rows or for all rows |
| Run | Start | `runs:write` | Starts an enrichment for chosen rows, or one that adds new rows |
| Run | Undo | `runs:write`, `rows:write` | Gives the rows of a run their old values |
| Table | Create | `schema:write` | Creates a table with its fields |
| Table | Delete | `schema:delete` | Deletes a table with its rows |
| Table | Get | `schema:read` | Gets a table with its fields and views |
| Table | Get Many | `schema:read` | Lists tables |
| Table | Restore | `schema:write` | Brings a deleted table back |
| Table | Update | `schema:write` | Changes the name or description of a table |
| Usage | Get | `usage:read` | Gets the credits and operations that are left |
| View | Create | `schema:write` | Saves a view with a filter, a sort and visible fields |
| View | Delete | `schema:write` | Deletes a view. The rows stay |
| View | Update | `schema:write` | Changes the name, the filter, the sort or the visible fields of a view |
| Workbook | Create | `schema:write` | Creates a workbook |
| Workbook | Delete | `schema:delete` | Deletes a workbook and the tables that are only in it |
| Workbook | Get Many | `schema:read` | Lists workbooks |

Four operations need `rows:read` as well: Row: Update when it looks for rows by fields, Row: Create or Update when it matches on several fields or a non-key field for rows without a Row ID, and Run: Start and Run: Estimate when **Rows By** is View or Filter. Run: Undo also needs `rows:write`. Without `rows:read`, an operation that writes rows gives back their IDs without values, and Row: Change Links returns empty `added`, `removed` and `total`.

An operation that lists something returns no items when nothing is found, and **Always Output Data** in the settings of the node makes the workflow go on.

An AI Agent in n8n can use the Supatable node as a tool. For operations that write rows (Row: Create, Row: Update, Row: Create or Update, Import: Start), the column mapper does not take an expression for the whole mapping, so select the table in the workflow and bind each column you want the agent to fill with `$fromAI()`. When used as a tool, **Return All** is hidden and **Limit** is capped at 100. When nothing matches, the agent gets the message "There are no results.", and an error tells it the reason and what to change.

For anything else in the [Supatable API](https://docs.supatable.co/api), choose **Custom API Call** under **Resource** or **Operation**, and use the **HTTP Request** node as the notice says. Select **Predefined Credential Type** and **Supatable API** there, and enter the full address, for example `https://api.supatable.co/v1/me`. The credential refuses every other address and does not follow redirects.

## Triggers

### Supatable Trigger

Starts the workflow at once. Choose what it listens to:

- Row Events: Row Created, Row Updated, Status Changed, Row Deleted. Needs `webhooks:manage` and `rows:read`.
- Run Events: Run Started, Run Completed, Run Completed With Errors, Run Failed, Run Cancelled, Run Expired. Needs `webhooks:manage` and `runs:read`.

The node creates its webhook in Supatable when you activate the workflow and deletes it when you deactivate the workflow. It checks the signature of every request and answers 401 to any other sender. For that, the clock of your server must be right to within 5 minutes.

Supatable must be able to reach n8n at a public HTTPS address. If n8n runs behind a proxy, set `N8N_WEBHOOK_URL` to that address. Versions of n8n before 2.35.0 call it `WEBHOOK_URL`.

An event of a row has the IDs of the row and the table. Turn on **Include Row Values** to get the values too. They are the values at the time n8n reads them, so a later change can already be in them. An event of a deleted row has no `row`. Reading row values or run details runs before n8n answers and takes at most 8 seconds; if it fails, n8n answers 500 and Supatable sends the event again for about 65 hours.

Each active trigger takes one webhook of your plan. Listening for a test event takes another one while it lasts. If events stop, deactivate the workflow and activate it again: that creates a missing webhook anew. If n8n moves to another address, the workflow makes a new webhook at its next start, and the old one stays in Supatable until you delete it there or it is stopped after 3 days of failed attempts.

Supatable stops a webhook when every attempt failed for 3 days, when n8n answers 410, or, with a key of a person, when that person leaves the team or may no longer edit notification destinations. Events that still wait then are not sent any more, also after the webhook was started again.

### Supatable Polling Trigger

Looks for rows on a schedule: New Rows, or New and Updated Rows. Use it when Supatable cannot reach your n8n, or when you need a filter or a view, which Supatable Trigger does not have. It needs `rows:read` and `schema:read`.

- Activating the workflow for the first time sets the starting point. Rows from before do not start it. If you turn the workflow off and on again later, it continues from its last saved point, including changes made while it was off. If n8n restarts before the first matching row is found, the restart sets a new starting point.
- A poll gives as many rows as **Limit** allows. The next poll goes on with the rest.
- Deleted rows are not seen.
- When you run it by hand, it shows the newest rows and does not move the starting point.

## Working with rows

### Mapping

**Map Each Column Manually** shows the fields of the table. An empty value changes nothing. To clear a field, use the expression `{{ null }}`.

**Map Automatically** takes the values of the incoming item by field name, from `fields` if the item has it and otherwise from the item itself. A name that the table does not have is an error, so put columns such as `row_number` of Google Sheets into **Ignore Input Fields**. An empty text clears a field that is not a text field. For a column that the saved form does not know yet (for example with a dynamic table or a field added after the step was saved), pass date values as `YYYY-MM-DD`, such as `{{ $today.toISODate() }}`, rather than a Date object.

**Typecast** is off. Turn it on to have text such as `"12"` converted to the type of the field. It does not guess the order of day and month and does not create new choices.

A choice is written by its ID or its exact label. Upper and lower case count.

A number field holds whole numbers up to 9007199254740991. A longer number, or one with more digits than the field can hold, is refused and never rounded. Use a text field for such values.

### Creating a row only once

Row: Create adds a row each time it runs. With the option **Request Key**, the same key gives back the same row for 24 hours, also in another execution. Use the ID of the order or message that the row is for, such as `{{ $json.order_id }}`. The same key with other values is an error. Rows with keys of their own go to Supatable one by one, so many rows take longer. To find a row by its values at any later time, use Row: Create or Update.

### Matching

- Row: Update finds rows by **Row ID** or by one or more fields. If the values fit more than one row, the item fails, unless you turn on **Update All Matches**.
- Row: Create or Update finds the row by a single key field (of any writable key type, including Yes or No), by up to 3 fields together, or by Row ID. An empty Row ID creates a row. An unknown one is an error. Matching on several fields or a non-key field for rows without a Row ID also needs `rows:read`.
- Prefer a key field, because its values are unique. With other fields, two steps at the same moment can still create the same row twice. When several rows have the values, the item fails and nothing changes. A date and time matches only when it was entered in the same form, with the same offset. In a table with more than 50,000 rows, one of the fields must be a key field.
- Two items for the same row in one request are refused. Remove duplicates first.
- **Only If Version** changes or deletes a row only if nobody changed it since you read it. A change of the status does not raise the version, so a row that somebody approved in the meantime is still changed or deleted.

### Links

A field of the type Link to Rows links a row to rows of another table. The other table shows the same links from its side.

- Row: Get and Row: Get Many can also return `links` with the first 100 linked row IDs and the total for each link field when **Include Linked Row IDs** is turned on.
- Row: Get Links lists the linked rows with their IDs and titles. Links to deleted rows are not in the list. The count of all links is in Row: Get with **Include Linked Row IDs**.
- Row: Change Links adds or removes links and keeps the others. **Set All Links** links exactly the rows you give, and **Remove All Links** removes every link. One step changes at most 200 links, so on a row with more it gives an error and no link changes: read the IDs with Row: Get Links and remove up to 100 at a time with **Add or Remove Links**. An empty text or list in Set All Links is an error, so a wrong expression cannot unlink everything. Without `rows:read`, `added`, `removed` and `total` in the output are empty (`null`).
- Row IDs come from Row: Get Many of the other table. Names are not taken, because several rows can have the same one.
- A change of links does not start Supatable Trigger.

### Deleted rows

Row: Delete moves a row to the deleted rows of its table. Row: Get Many Deleted lists them, the last deleted first, and `purge_at` says when a row goes for good. It is empty when no time is set. Row: Restore brings a row back with its values, status and links. It fails for a row whose key value another row has now, or whose values do not fit the fields any more. Restoring starts no trigger for the row itself. Rollups are calculated again, and a row whose rollup changes can start one.

### Field keys

**Field Keys** decides how the values in the output are named. Name is the default and is easy to read: `{{ $json.fields.Company }}`. An expression with a name stops working when somebody renames the field. Choose ID for workflows that must survive that: `{{ $json.fields.f_company }}`.

Fields that you choose from a list in the node are always stored by ID.

### Filters

**Filter By** offers:

- **All Rows**
- **View**: the filter that is saved in the view. You can narrow it further with rules or JSON.
- **Rules**: fields, operators and values. The operators fit the type of the field.
- **JSON**: `{ "mode": "all", "rules": [{ "field": "Employees", "op": "gte", "value": 50 }] }`

An empty filter is an error and never means all rows. Run: Start has no All Rows, so a missing filter cannot start a paid run for the whole table.

A filter has up to 50 rules. A text in a rule has up to 500 characters, an upper value up to 64, and a list up to 100 values. A search takes 3 to 200 characters, and at most 198 when it has a colon or starts with a quote or `[`. Sorting by a Text or URL field compares the first 128 characters, then the Row ID.

### Statuses

A row is Active, To Review, Rejected or Archived. Get Many and Count look at active rows unless you choose **Statuses**. If rows are missing, check whether they are still To Review, which a table can give to its new rows.

## Imports

Import: Start hands all input items to Supatable as the rows of one import, which writes them in the background. Use it for many rows. For a few, Row: Create gives back the rows at once.

- One import has up to 10,000 rows or 4 MB. More rows become several imports, one after the other, because a branch takes one import at a time. The step then waits for each import before it starts the next, up to 30 minutes for each, also when you did not ask it to wait. If that is not enough, it fails and says which import goes on and how many rows were not sent.
- The output has one item for each import, not one for each row. It belongs to all input items of the import.
- A wrong value fails only its row, and the others are written. Import: Get Results lists the failed rows with the reason. `index` is the place of the row in its import and starts at 0. The results are kept for 30 days, or until the table or branch is removed for good (after a deleted table's `restorable_until`).
- A field name that the table does not have refuses the whole import.
- **Mode** Create or Update matches by one key field. A row with an empty key field fails.
- An import cannot fill fields that link rows. Use Row: Change Links after it.

Import: Start does not wait unless you turn on **Wait for the End**. It then reads the import until it has ended, for as long as **Longest Wait** allows. If somebody else imports into the same table branch, waiting for that import shares the same **Longest Wait** time. After that the output is the import as it is, and the import goes on. Only the last import of a table branch can still be open then, because the step always waits for the ones before it.

An import has ended only when `poll_after_seconds` in its output is empty. As long as it has a value, wait for that many seconds and read the import again. One wait is 15 seconds at most, so a long import needs several: for large ones do not keep one step open, but build a loop of a **Wait** node, Import: Get and an **If** node that leaves it when `poll_after_seconds` is empty. Then look at `status`: an import can also end early, and `failure_reason` says why. A hint at the output names every import that has not ended. Import: Get gives back the 10 most useful fields of an import by default; turn off **Simplify** for all of them, or choose **Output** when an AI agent uses the node.

Without **Wait for the End** the step tries only a few times when another import writes to the same branch, also one from the console. If the other import still goes on after the last try, in both cases, the step fails with the code `import_in_progress` and has started nothing. Every try has the same key, so nothing is imported twice.

**Request Key** protects against importing twice across executions, for example after a restart or a manual retry. A second start with the same key gives back the same import for 24 hours. Use something that stays the same when the workflow repeats, such as the ID of a file or event. One key belongs to one set of import settings: items with different settings that share the same key are refused before anything starts. When one group splits into several imports, the node adds `~supatable-chunk-<number>` to the key for further parts, so keys must not end in that suffix or in `~supatable-retry-<hash>`, and the whole key (with the suffix when split) can be at most 255 characters.

## Deleting

Field: Delete, Table: Delete and Workbook: Delete remove data for everybody in the team. They need the scope `schema:delete`, and they do nothing until you turn on **I Understand That This Deletes Data**.

The node asks Supatable what would be lost and deletes at once. Nobody sees the answer in between, so the switch is the only question. The delete is sent for exactly what the answer named: when something new uses the table in that moment, it was empty and has rows now, or a run became active when none was, the step fails with the code `impact_changed` and nothing is deleted. The output has the `id` of what was deleted, and `impact`, for example the number of rows and the names of linked tables. More rows in a table that had some already do not stop the delete. For a workbook, `impact.rows` and `impact.active_runs` are empty unless you add the option **Count Rows and Active Runs First**. It counts what the tables that go with it have, and it does not stop the delete. In a very large workbook counting can take too long: the step then fails and nothing is deleted.

| What | What goes with it | How it comes back |
|-|-|-|
| Field | Its values in every row of the branch | Only in the console, from an earlier version of the fields, and only when no row, deleted ones too, had a value in it. `impact.restorable` is `console` then, and otherwise empty: nobody can bring it back |
| Table | All its branches and rows. Enrichments and webhooks that use it stay but stop working | Table: Restore, until the time in `impact.restorable_until` |
| Workbook | Tables that are in no other workbook, and its reports, which `impact.reports` names. | The tables with Table: Restore. The workbook itself and its reports do not come back |
| View | Nothing. View: Delete needs only `schema:write` | It does not come back |

A key field and a field that links rows can never be deleted here. A field that an enrichment, a view, a rollup of a linked table, an open review or a webhook (in its `field_ids`) uses has to be removed there first, and the error names what uses it. A view that only hides the field does not stop the delete: it loses the hidden column and gets a new `revision`.

A table with 250,000 rows or more can be too large to delete in one step. The step then fails with the code `table_too_large`, nothing is deleted, and another try ends the same way. Delete rows with Row: Delete first, which do not come back with the table, and for a workbook its large tables one by one. When such a table is too large to restore, ask Supatable support.

Table: Restore takes the ID or the old address of the table, because the lists do not show deleted tables. Table: Delete gives the ID as `id`, and Workbook: Delete gives those of its tables in `impact.tables_deleted`. The key needs `schema:write` for it. Rows that were deleted before the table stay deleted.

## Enrichment runs

Run: Start gives back the run at once and does not wait for its end. To go on when it has ended, use Supatable Trigger with Run Completed and Run Completed With Errors in a second workflow. Without a trigger, wait and ask with Run: Get. `poll_after_seconds` says how long to wait. Stop when it is empty, when the status is `paused`, or after a time of your own.

A paused run sends no event and does not go on by itself. Use Run: Resume before `pause_expires_at`, and it goes on with the rows that are left, or end it with Run: Cancel. If nobody does, it ends as Run Expired after 1 to 30 days, and after `pause_expires_at` it cannot be resumed any more even while its status still says `paused` for a short time. In the first seconds after a pause Supatable can answer with 503, and the node waits and tries again by itself. `status_reason` says why it is `paused`:

| `status_reason` | What happened | What helps |
|-|-|-|
| `quota_exceeded` | Operations, AI credits or data credits are used up. AI credits and data credits have a limit for each month and one for each day (UTC), and the run pauses at the one it meets first | Wait: `status_message` says which are used up, and when new ones come. Then resume. Usage: Get has the numbers of the month and the day |
| `run_timeout` | The run took longer than its **Run timeout** | Resume at once. If it happens often, set a longer time in Supatable |
| `row_limit_reached` | The plan has no room for more rows | Delete rows or change the plan, then resume. Waiting does not help |
| Empty | Somebody paused it, in Supatable or with Run: Pause | Resume |

With `run_timeout` a run can also end as `failed`: **On Run timeout** in the settings of its enrichment decides that. Run: Resume takes only paused runs, but a failed run can go on in Supatable, whatever made it fail: open it there and select **Resume**, and it goes on with the rows that are left. Or start a new run on the rows that still have no value. Run: Retry with **All Rows** runs and pays every row again.

Run: Pause works only for a run that is running. Work that was sent to a data source already is finished first and can still use credits. A run that is still queued has to be cancelled instead. While a run is being resumed, Supatable answers a pause or a cancel with 503, and the node waits and tries again by itself.

Run: Undo gives the rows that an ended run changed the values they had before. Rows that were changed since then stay as they are. Credits are not given back. What the run sent to a connected app is not taken back. A large run can need several calls, and a row that something else changes at that moment waits for the next one: repeat the step until `complete` is true. `already_restored` counts the rows that an earlier call gave back.

A run that Supatable starts by itself ends as Cancelled with the `status_reason` `enrichment_disabled` when its enrichment was off. It was skipped and changed nothing.

Run: Get and Run: Get Many give back the 10 most useful fields of a run. Turn off **Simplify** for all of them. When an AI agent uses the node, **Output** offers Simplified, Raw or Selected Fields instead.

To read or count the rows of a run, or to estimate or start another run on them, add **Run ID** to the options of Row: Get Many, Row: Count, Run: Estimate or Run: Start. You get the rows in which it filled a cell, found the same value, failed or lacked a needed input. A row for which no source had a value, or that had values already, can be missing. **Run Rows** limits them to the failed ones. The key also needs `runs:read` for that.

Items with the same settings go into one run.

### Enrichments that add new rows

Some enrichments do not work on rows that are there: they fetch a list and add a row for each result. The lists of enrichments mark them with "(adds new rows)", and Enrichment: Get Many gives them `starts_from` with the value `nothing`. To start one, choose it and set **Rows By** to **No Rows**. Fields, rows and write mode are not used then, and the node does not send them.

- Run: Estimate cannot say how many rows such a run will find. `row_count` is empty, `row_count_reason` says why, and `fixed_amount` of each balance is the part that is known.
- Leave **Highest Cost** empty. Without an estimate there is nothing to compare it with, so the start fails with the code `estimate_unavailable`.
- `rows_total` of its runs stays empty, also when they have ended. Show `rows_processed`, not a percentage.
- It has one run at a time. A second start fails with the code `enrichment_already_running`, and the error names the other run. A paused run counts too: resume it or end it with Run: Cancel. The node does not repeat this by itself.
- Run: Retry cannot repeat such a run. Start the enrichment again. Run: Undo does not remove the rows it added: delete them with Row: Delete.

An enrichment that cannot be started from here at all, because a later version of Supatable added its kind, is left out of the list of Run: Start.

An enrichment belongs to one branch of its table. With **Branch**, choose an enrichment of that branch. With one of another branch the step fails with status 404. When runs of other items started before, the error names them, and they go on.

**Highest Cost** is compared with the estimate before the start. A run above it does not start. It does not stop a run that costs more than its estimate.

**Request Key** protects against paying twice. A second start with the same key gives back the first run. Use something that stays the same when the workflow repeats, such as `{{ $json.event_id }}`. One key belongs to one set of run settings: items with different settings that share the same key are refused before anything starts. When one group has more rows than a run can take, the node splits it and adds `~supatable-chunk-<number>` to the key for further runs, and adds `~supatable-retry-<hash>` when retrying remaining rows after a partial failure under Continue On Fail, so keys must not end in either suffix and the whole key (with the suffix when split) can be at most 255 characters.

Your plan limits how many runs the team can have at once. On Free and Mini it is one. When the limit is reached, the node waits and tries again, then the step fails with **Too many runs at the same time**. A trigger does not get the event again, so the rows stay without a value until you retry the execution. If this happens often, collect the rows and start one run for all of them, as `enrich-rows-on-schedule.json` does.

## Limits

The limits depend on your plan. The node reads them from the API at the start of an execution and has no numbers of its own, so a change of plan needs no change in your workflows. They cover the rows in one request, the rows in one run and the requests at the same time.

- Items are grouped into requests as large as the plan allows. You do not need a Loop Over Items node.
- All keys of a team share the limits. The node leaves room for one other request.
- When the API says that there are too many requests, the node waits as long as the API asks and tries again, at most 3 times and at most 60 seconds each time.
- The number of keys and active webhooks also depends on the plan.

Usage: Get shows what is left of your credits and operations.

## What it cannot do yet

- **Files.** File fields are read-only. There is no upload of a file and no download as binary data.
- **Links by name.** A field with links to rows of another table gives their labels as text and takes a list of row IDs, not names. In Row: Create and Row: Update the list replaces all links that the row has in this field. [Row: Change Links](#links) changes single ones.
- **Other read-only fields.** Lookup, rollup, formula and JSON fields can be read, not written.
- **New fields** have one of 9 types: Text, URL, Number, Yes or No, Date, Date and Time, Select, Multi-Select, Link to Rows. Table: Create makes all of them but the last, so add links with Field: Create.
- **Import: Start** matches by one key field, not by several fields together. Row: Create or Update can do that.
- **A view** can be made only as a grid. Of a board or a chart only the name can change, and a view cannot filter by Row ID, Created At or Updated At, nor sort by Updated At.
- **Comments and forms.** Supatable has neither, so there are no operations or events for them.

## Repeated delivery

Supatable delivers every event at least once. An event can arrive twice, and events can arrive in another order than they happened. If n8n does not answer within 10 seconds, Supatable tries again for about 65 hours.

To handle each event once, put a **Remove Duplicates** node after the trigger, with the operation **Remove Items Processed in Previous Executions** and this value:

| Events | Value |
|-|-|
| Row Events | `{{ $json.event_id }}:{{ $json.row_id }}` |
| Run Events | `{{ $json.event_id }}` |

One event can hold several rows, so `event_id` with `row_id` finds repeats for row events.

When **Include Row Values** is on, or for Run Events, the trigger reads the rows or the run before n8n answers, for at most 8 seconds. If that read fails, n8n answers 500, shows a failed execution with the reason, and Supatable sends the event again for about 65 hours. Retrying that failed execution in n8n does not bring the event back: fix the cause and let Supatable send the event again. Rows or runs that are already gone are no error.

When a later step fails after the trigger has passed the event on, you can retry that execution in n8n. n8n goes on at the failed step and keeps the results of the steps before it. Sending the delivery again from Supatable does not help: it has the same `event_id` (with `row_id` for row events), so **Remove Duplicates** drops it and the execution ends without an error.

With **Retry On Fail**, the node runs in the same execution and sends the same automatic key, so Supatable does the work once. Retrying a failed execution in n8n starts a new execution with new automatic keys: a write is then safe to repeat only when you set a **Request Key** of your own (on Row: Create, Run: Start, Run: Retry and Import: Start). Without one, check whether the write was saved before you retry the execution.

## Loops

A workflow that changes what it listens to starts itself again without end, and can use up your credits.

- Supatable Trigger and the same table: choose **Only These Field Names or IDs** and leave out the fields that the workflow writes. **Ignore Changes Made by Runs** leaves out changes by enrichments, but not those by your workflow.
- Run events: choose enrichments that the workflow does not start.
- Supatable Polling Trigger: watch New Rows, and not New and Updated Rows, if the workflow changes rows of the same table.

## Errors

An error has a title, a description that says what to do, a code and a request number. Give the number to support if you need help.

With **On Error** set to continue, each refused row fails on its own and the rest is saved. The failed item has `error` and `message`. Without it, the first refusal stops the workflow, and rows that were done before it stay so, also those of the same request of Row: Delete and Row: Restore. The error says how many. For a long list, continue on errors and use Create or Update with a key field, so that you can send the list again.

| Status | Meaning |
|-|-|
| 401 | The key is wrong, expired or revoked, or belongs to a person who left the team |
| 402 | No operations are left, or the estimate is above Highest Cost. When operations, AI credits or data credits run out later, the run is paused, see [Enrichment runs](#enrichment-runs) |
| 403 | The key has no such scope, or the role or the plan does not allow it |
| 404 | The table, row or run does not exist, or the key cannot see it. With the code `unknown_route` the address is wrong |
| 409 | Something changed in the meantime, for example the version of the row, or something else is in the way: another import of the branch, several rows with the same values, or what uses a field |
| 422 | A value or a setting is not valid, or a table is too large to delete. The message names the field, or the limit that was passed |
| 429 | Too many requests, also after waiting |
| 5xx | Supatable has a problem. Try again later |

If the answer to a write is lost, the message says that the change may have been saved. Check before you repeat it in a new execution.

## Example workflows

The folder [`examples`](https://github.com/supatable/n8n-nodes-supatable/tree/main/examples) has workflows to import with **Import from File**. Each has a note with the steps to set it up: choose your credentials, table and fields.

| File | What it does |
|-|-|
| `new-row-to-message.json` | Posts every new row to Slack |
| `sheet-to-table.json` | Creates or updates rows from a Google Sheet every morning and reports the lines that were refused |
| `enrich-new-rows.json` | Starts an enrichment for every new row, with a highest cost |
| `enrich-rows-on-schedule.json` | Starts one run every morning for the new rows without a value, for plans with one run at once |
| `enriched-rows-to-message.json` | Goes on when an enrichment has ended and posts the filled rows of that run |
| `daily-run-report.json` | Posts the runs of the last day and the credits that are left |
| `bulk-import.json` | Receives a list from another program, creates or updates a row for each entry and reports the entries that were refused |
| `new-rows-to-sheet.json` | Looks for new rows on a schedule and adds them to a Google Sheet |

## Why the node is programmatic

n8n recommends the declarative style for nodes that only pass parameters to a REST API. This node does more:

- It groups items into requests by the limits of the plan and gives each item its own result or error.
- It repeats a request with the same key, so that a lost answer does not create a second row or a second paid run.
- It builds the list of columns from the fields of the table.
- It checks signatures, looks after its webhooks and keeps the state of a poll. n8n needs the programmatic style for triggers in any case.

The package has no runtime dependencies.

## Development

Use Node.js 24.24, as the workflows do. Node.js 22.23 works too.

```sh
npm ci --ignore-scripts
npm run dev    # n8n with this node, on http://localhost:5678
npm run lint
npm test
npm run scan   # builds, then runs the check that n8n uses for community packages
```

To release a version, set it in `package.json` and `package-lock.json`, describe it in `CHANGELOG.md` and push a tag with the same number, for example `0.1.0`. GitHub Actions then publishes the package with a provenance statement.

## Links

- [Changelog](https://github.com/supatable/n8n-nodes-supatable/blob/main/CHANGELOG.md)
- [Supatable API](https://docs.supatable.co/api)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes)

## License

[MIT](https://github.com/supatable/n8n-nodes-supatable/blob/main/LICENSE)
