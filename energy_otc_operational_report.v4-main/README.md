## Application Details
|               |
| ------------- |
|**Generation Date and Time**<br>Mon Dec 14 2026 17:15:24 GMT+0000 (Coordinated Universal Time)|
|**App Generator**<br>SAP Fiori Application Generator|
|**App Generator Version**<br>1.34.0|
|**Generation Platform**<br>SAP Business Application Studio|
|**Template Used**<br>List Report Page V4|
|**Service Type**<br>SAP System (ABAP On-Premise)|
|**Service URL**<br>http://saps4hana:44300/sap/opu/odata4/sap/zui_otcoperationalreport_o4/srvd/sap/zui_otcoperationalreport/0001/|
|**Module Name**<br>energy_otc_operational_report|
|**Application Title**<br>Energy OTC Operational Report|
|**Namespace**<br>zns.zf_otc|
|**UI5 Theme**<br>sap_horizon|
|**UI5 Version**<br>1.120.14|
|**Enable TypeScript**<br>False|
|**Add Eslint configuration**<br>True, see https://www.npmjs.com/package/@sap-ux/eslint-plugin-fiori-tools#rules for the eslint rules.|
|**Value Help Metadata**<br>Downloaded for external services|
|**Main Entity**<br>ZC_OPERATIONAL_REPORT|

## energy_otc_operational_report

An SAP Fiori application.

### Starting the generated app

-   This app has been generated using the SAP Fiori tools - App Generator, as part of the SAP Fiori tools suite.  To launch the generated application, run the following from the generated application root folder:

```
    npm start
```

- It is also possible to run the application using mock data that reflects the OData Service URL supplied during application generation.  In order to run the application with Mock Data, run the following from the generated app root folder:

```
    npm run start-mock
```

#### Pre-requisites:

1. Active NodeJS LTS (Long Term Support) version and associated supported NPM version.  (See https://nodejs.org)



## V2 → V4 port (custom page)

The report screen of the former OData V2 app runs on the OData V4 service `zui_otcoperationalreport_o4`
as a Fiori elements custom page (Flexible Programming Model).

| File | Purpose |
| --- | --- |
| `webapp/annotations/annotation.xml` | **Filter fields and table columns** (see below) |
| `webapp/ext/view/Report.view.xml` | Page frame: variant management, filter bar, buttons, table (no fields) |
| `webapp/ext/controller/Report.controller.js` | V2 logic: defaults, value helps, totals, subtotals, column settings, Excel export, Update Plants |
| `webapp/css/style.css` | V2 styles |

### Maintaining filter fields and table columns

Only `annotations/annotation.xml` needs to change:

* **Filter field**: add a `<PropertyPath>` to `UI.SelectionFields`. Edm.Date fields become date ranges,
  all others multi-value inputs with value help. The filter name is the property's `Common.Label`.
* **Table column**: add a `UI.DataField` (Value + Label) to `UI.LineItem`. The order in the annotation is the
  column order. Optional: `HTML5.CssDefaults` width, `UI.Hidden` = hidden by default (can be shown via Settings).
* **Value helps** come from the value lists of the V4 service (key and description from the value list
  definition). Properties without a value list, and Product Hierarchy (its value list in the service points to
  ZCDS_OTC_EMAIL), show the distinct values found in ZC_OPERATIONAL_REPORT.

Default filter values need these properties in `UI.SelectionFields`: `SalesOrganization`, `open_status_desc`, `CreationDate`.

"Update Plants" writes through `API_SALES_ORDER_SRV` (OData V2); everything else uses the V4 service.
