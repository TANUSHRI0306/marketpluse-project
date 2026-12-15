# CSV import and export

[Back to README](../README.md)

### CSV import and export

Signed-in workspace users can open **CSV import / export** in the app navigation. The matching authenticated API endpoints are `GET /api/data-transfer/:entity/export`, `POST /api/data-transfer/:entity/preview`, and `POST /api/data-transfer/:entity/import`, where `:entity` is `companies`, `contacts`, `leads`, or `campaigns`. CSV imports are available to any authenticated workspace member because CRM records follow the shared workspace access policy; there are no role or ownership fields in the import schema.

Use **Download template** for the exact headers. Supported columns are:

| Entity | CSV columns | Required columns |
| --- | --- | --- |
| Companies | `name, website, domain, industry, companySize, location, description, status` | `name` |
| Contacts | `firstName, lastName, email, jobTitle, phone, companyDomain, companyName` | `firstName, lastName, email` |
| Leads | `contactEmail, companyDomain, companyName, source, status, priority, score, notes` | None; all Lead fields are optional in the existing model |
| Campaigns | `name, type, status, startDate, endDate, budget` | `name` |

For example, a company CSV can contain:

```csv
name,website,domain,industry,status
Example Company,https://example.com,example.com,Technology,prospect
```

Contact and Lead references use existing company domain or company name, and contact email, rather than MongoDB IDs. A reference must match exactly one existing record. Lead imports do not set `assignedTo`; imported leads are unassigned. Dates accept ISO calendar dates (`2026-12-14`) or timezone-qualified ISO date-times. Enum fields must use the existing model options shown by the relevant forms/API; blank optional values use model defaults where defined.

Allowed values are Company status `prospect`, `customer`, `partner`, `inactive`; Lead source `website`, `referral`, `social_media`, `email_campaign`, `event`, `advertisement`, `partner`, `outbound`, `other`; Lead status `new`, `contacted`, `qualified`, `converted`, `lost`; Lead priority `low`, `normal`, `high`; Campaign type `email`, `social_media`, `content_marketing`, `paid_search`, `display_ads`, `event`, `webinar`, `referral`, `other`; and Campaign status `draft`, `active`, `paused`, `completed`. Model defaults apply to blank optional fields (for example, Company status defaults to `prospect`, Lead status to `new`, Lead priority to `normal`, and Campaign status to `draft`). When both company reference columns are supplied, `companyDomain` is used.

Files are limited to 1 MB, 500 data rows, 24 columns, and 8,000 characters per cell. Headers must be unique and supported for the selected entity. The preview checks field/model validation, references, and duplicates against the connected database without returning raw row values. Review the row report and explicitly confirm before the import request. The server verifies that the imported file is byte-for-byte the one that was previewed.

Imports use predictable **partial success**: each ready row is inserted independently, invalid rows fail, and duplicate rows are skipped; existing records are never updated. Duplicate checks use Company domain (or name when domain is blank), Contact email, a Lead's contact/company/source combination, and Campaign name/type/start date. These are best-effort business duplicate checks because the existing schemas do not define unique constraints for all those combinations; concurrent imports can race. If an audit write fails after a row was inserted, the API stops and reports that the last row may already have been saved. Refresh records or preview again before retrying. No CSV cell contents are written to audit metadata.

Exports stream only the listed safe entity fields and support existing filters: Company `industry`/`status`, Contact `company`, Lead `contact`/`company`/`assignedTo`/`unassigned`/`source`/`status`/`minScore`/`maxScore`, and Campaign `status`/`type`. Passwords, tokens, assignee details, and MongoDB internal fields are not exported. Values beginning with spreadsheet formula characters are prefixed safely to reduce formula execution risk when opening the file in spreadsheet software.

Preview, reference resolution, duplicate checks, and imports require a live MongoDB connection. If the database is unavailable, the preview/import fails before inserting records; exports also return an unavailable response. No database records are created by setup or tests.
