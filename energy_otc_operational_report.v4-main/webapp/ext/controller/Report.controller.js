/**
 * OTC Operational Report – custom page (Fiori elements Flexible Programming Model)
 *
 * Port of controller/View1.controller.js from the OData V2 app
 * (ZC_OTC_OPERATIONAL_REPORT_CDS) to the OData V4 service
 * zui_otcoperationalreport (entity set ZC_OPERATIONAL_REPORT).
 *
 * What changed versus the V2 controller:
 *  - All reads use the OData V4 model (bindList + requestContexts) instead of ODataModel V2#read.
 *  - Value helps / suggestions / company-code-by-email lookup use the V4 value-help (F4) services,
 *    resolved through ODataMetaModel#requestValueListInfo on the matching ZC_OPERATIONAL_REPORT property.
 *  - "Update Plants" still writes through API_SALES_ORDER_SRV (the V4 report service is read-only).
 *  - UI5 classes are required explicitly so the code does not rely on global namespaces being loaded.
 *  - Duplicate method definitions from the V2 file (onExit, onFilterChange, onAfterVariantLoad) were merged
 *    so the behaviour that actually ran in V2 is preserved.
 */
sap.ui.define([
    "sap/fe/core/PageController",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/export/Spreadsheet",
    "sap/ui/export/library",
    "sap/ui/model/json/JSONModel",
    "sap/m/p13n/Engine",
    "sap/m/p13n/SelectionController",
    "sap/m/p13n/SortController",
    "sap/m/p13n/GroupController",
    "sap/m/p13n/MetadataHelper",
    "sap/m/table/ColumnWidthController",
    "sap/ui/model/Sorter",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/FilterType",
    "sap/ui/core/library",
    "sap/ui/core/Item",
    "sap/ui/comp/smartvariants/PersonalizableInfo",
    "sap/ui/comp/valuehelpdialog/ValueHelpDialog",
    "sap/ui/comp/filterbar/FilterBar",
    "sap/ui/comp/filterbar/FilterGroupItem",
    "sap/ui/table/library",
    "sap/ui/table/Table",
    "sap/ui/table/Column",
    "sap/ui/layout/Grid",
    "sap/ui/layout/GridData",
    "sap/m/library",
    "sap/m/MultiInput",
    "sap/m/Token",
    "sap/m/Dialog",
    "sap/m/BusyDialog",
    "sap/m/SelectDialog",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/m/List",
    "sap/m/CustomListItem",
    "sap/m/HBox",
    "sap/m/VBox",
    "sap/m/Toolbar",
    "sap/m/ToolbarSpacer",
    "sap/m/Button",
    "sap/m/CheckBox",
    "sap/m/Text",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/MultiComboBox",
    "sap/m/ColumnListItem",
    "sap/m/Column",
    "sap/m/Table",
    "sap/ui/thirdparty/jquery",
    "sap/base/Log",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/m/DateRangeSelection",
    "sap/m/Link"
], function (PageController, MessageBox, MessageToast, Spreadsheet, exportLibrary, JSONModel, Engine,
    SelectionController, SortController, GroupController, MetadataHelper, ColumnWidthController, Sorter,
    Filter, FilterOperator, FilterType, CoreLibrary, Item, PersonalizableInfo, ValueHelpDialog,
    CompFilterBar, FilterGroupItem, tableLibrary, UiTable, UiColumn, Grid, GridData, mLibrary, MultiInput,
    Token, Dialog, BusyDialog, SelectDialog, StandardListItem, SearchField, List, CustomListItem, HBox,
    VBox, Toolbar, ToolbarSpacer, Button, CheckBox, Text, Label, Input, MultiComboBox, ColumnListItem,
    MColumn, MTable, jQuery, Log, ODataModel, DateRangeSelection, Link
) {
    "use strict";

    /** Entity set of the V4 report service */
    const REPORT_PATH = "/ZC_OPERATIONAL_REPORT";

    /**
     * Property of ZC_OPERATIONAL_REPORT whose value list (F4 service) exposes ZCDS_OTC_EMAIL.
     * The backend attached ZCDS_OTC_EMAIL as the value help of ProductHierarchy.
     */
    const EMAIL_VALUE_LIST_PROPERTY = "ProductHierarchy";

    /** Vocabularies read from annotations/annotation.xml */
    const UI_VOC = "com.sap.vocabularies.UI.v1";
    const COMMON_VOC = "com.sap.vocabularies.Common.v1";
    const HTML5_VOC = "com.sap.vocabularies.HTML5.v1";

    /** Local ID prefixes of the generated filter controls and table columns */
    const FILTER_ID_PREFIX = "flt_";
    const COLUMN_ID_PREFIX = "col_";

    /**
     * Filter properties whose value help shows the distinct values found in ZC_OPERATIONAL_REPORT.
     * ProductHierarchy: its value list in the V4 service points to ZCDS_OTC_EMAIL (used for the
     * e-mail -> company code lookup), not to product hierarchies.
     */
    const REPORT_VALUE_HELP_PROPERTIES = ["ProductHierarchy"];

    /** String properties holding dates as YYYYMMDD (shown as MM/DD/YYYY) */
    const STRING_DATE_FIELDS = ["DeliveryDate", "service_render_date"];

    /** Edm types that are converted to JS numbers after reading (so sorting/subtotals are numeric) */
    const NUMERIC_EDM_TYPES = ["Edm.Decimal", "Edm.Double", "Edm.Single", "Edm.Byte", "Edm.Int16", "Edm.Int32", "Edm.Int64", "Edm.SByte"];

    return PageController.extend("zns.zfotc.energyotcoperationalreport.ext.controller.Report", {

        onInit: async function () {
            if (PageController.prototype.onInit) {
                PageController.prototype.onInit.apply(this, arguments);
            }
            this._suggestTimers = {};
            this._aFilterDefs = [];
            this._aColumnDefs = [];
            this.applyData = this.applyData.bind(this);
            this.fetchData = this.fetchData.bind(this);
            this.getFiltersWithValues = this.getFiltersWithValues.bind(this);
            this.oSmartVariantManagement = this.getView().byId("svm");
            this.oExpandedLabel = this.getView().byId("expandedLabel");
            this.oSnappedLabel = this.getView().byId("snappedLabel");
            this.oFilterBar = this.getView().byId("filterbar");
            this.oTable = this.getView().byId("otcTable");
            this.oFilterBar.registerFetchData(this.fetchData);
            this.oFilterBar.registerApplyData(this.applyData);
            this.oFilterBar.registerGetFiltersWithValues(this.getFiltersWithValues);

            // Hide results area until the first "Go"
            this.byId("otcTable").setVisible(false);
            this.byId("buttons").setVisible(false);

            // e-mail -> company codes runs in parallel with reading the annotations
            const pCompanyCodes = this._loadUserCompanyCodes();

            // Filter fields (UI.SelectionFields) and table columns (UI.LineItem) from annotation.xml
            try {
                await this._buildFromAnnotations();
            } catch (e) {
                Log.error("Filter fields / columns could not be created from the annotations", e);
                MessageBox.error("Filter fields and table columns could not be read from the annotations.");
            }
            const aCompanyCodes = await pCompanyCodes;

            const oPersInfo = new PersonalizableInfo({
                type: "filterBar",
                keyName: "persistencyKey",
                dataSource: "",
                control: this.oFilterBar
            });
            this._registerForP13n();
            this.oSmartVariantManagement.addPersonalizableControl(oPersInfo);
            this.oSmartVariantManagement.initialise(function () { }, this.oFilterBar);

            // Default: Sales Organization = company codes assigned to the user's e-mail
            const oCompanyMI = this._getFilterControl("SalesOrganization");
            if (oCompanyMI && oCompanyMI.isA("sap.m.MultiInput")) {
                oCompanyMI.removeAllTokens();
                (aCompanyCodes || []).forEach(function (code) {
                    if (code) {
                        oCompanyMI.addToken(new Token({ key: code, text: code }));
                    }
                });
            }

            // Default: Order Status = Open
            const oMI = this._getFilterControl("open_status_desc");
            if (oMI && oMI.isA("sap.m.MultiInput")) {
                const hasOpen = (oMI.getTokens() || []).some(function (t) { return t.getKey() === "Open" || t.getText() === "Open"; });
                if (!hasOpen) {
                    oMI.addToken(new Token({ key: "Open", text: "Open" }));
                }
            }

            // Default: Creation Date = last 6 months
            const oDRS = this._getFilterControl("CreationDate");
            if (oDRS && oDRS.isA("sap.m.DateRangeSelection")) {
                const today = new Date();
                const sixMonthsBack = new Date(today);
                sixMonthsBack.setMonth(sixMonthsBack.getMonth() - 6);
                today.setHours(0, 0, 0, 0);
                sixMonthsBack.setHours(0, 0, 0, 0);
                oDRS.setDateValue(sixMonthsBack);
                oDRS.setSecondDateValue(today);
            }
        },

        // ------------------------------------------------------------------
        // Filter fields and table columns from annotations
        // ------------------------------------------------------------------

        /** Reads UI.SelectionFields / UI.LineItem and creates the filter bar items and table columns */
        _buildFromAnnotations: async function () {
            const oMetaModel = this._getMainModel().getMetaModel();
            const mProps = await this._getReportProperties();
            const aSelectionFields = (await oMetaModel.requestObject(REPORT_PATH + "/@" + UI_VOC + ".SelectionFields")) || [];
            const aLineItem = (await oMetaModel.requestObject(REPORT_PATH + "/@" + UI_VOC + ".LineItem")) || [];

            // --- Filter fields ---
            for (const oEntry of aSelectionFields) {
                const sProp = oEntry && oEntry.$PropertyPath;
                if (!sProp || !mProps[sProp]) {
                    Log.warning("UI.SelectionFields: property " + sProp + " not found in ZC_OPERATIONAL_REPORT");
                    continue;
                }
                if (this._getFilterControl(sProp)) {
                    continue; // listed twice
                }
                const sLabel = (await oMetaModel.requestObject(REPORT_PATH + "/" + sProp + "@" + COMMON_VOC + ".Label")) || sProp;
                const bDate = mProps[sProp] === "Edm.Date";
                const sLocalId = FILTER_ID_PREFIX + sProp;
                const sId = this.getView().createId(sLocalId);
                let oControl;
                if (bDate) {
                    oControl = new DateRangeSelection(sId, {
                        displayFormat: "yyyy-MM-dd",
                        valueFormat: "yyyy-MM-dd",
                        delimiter: " to ",
                        placeholder: "Select " + sLabel.toLowerCase() + " range",
                        change: this.onCreationDateChange.bind(this)
                    });
                } else {
                    oControl = new MultiInput(sId, {
                        showSuggestion: true,
                        startSuggestion: 1,
                        showValueHelp: true,
                        placeholder: "Enter " + sLabel,
                        suggest: this.onSuggest.bind(this),
                        valueHelpRequest: this.onValueHelpRequest.bind(this),
                        change: this.onMultiInputChange.bind(this),
                        tokenUpdate: this.onTokenUpdate.bind(this)
                    });
                }
                oControl.data("property", sProp);
                oControl.data("title", sLabel);
                this.oFilterBar.addFilterGroupItem(new FilterGroupItem({
                    groupName: "Group1",
                    name: sProp,
                    label: sLabel,
                    visibleInFilterBar: true,
                    control: oControl
                }));
                this._aFilterDefs.push({ property: sProp, label: sLabel, isDate: bDate, id: sLocalId });
            }

            // --- Table columns ---
            const oTable = this.byId("otcTable");
            const oMenu = this.byId("menu");
            aLineItem.forEach(function (oRecord) {
                const sProp = oRecord && oRecord.Value && oRecord.Value.$Path;
                if (!sProp) {
                    return; // only data fields with a property path become columns
                }
                if (!mProps[sProp]) {
                    Log.warning("UI.LineItem: property " + sProp + " not found in ZC_OPERATIONAL_REPORT");
                    return;
                }
                const sKey = COLUMN_ID_PREFIX + sProp;
                if (this.byId(sKey)) {
                    return; // listed twice
                }
                const sLabel = (typeof oRecord.Label === "string" && oRecord.Label) || sProp;
                const oCss = oRecord["@" + HTML5_VOC + ".CssDefaults"];
                const oColumn = new UiColumn(this.getView().createId(sKey), {
                    label: new Text({ text: sLabel, wrapping: false }),
                    template: this._createCellTemplate(sProp, mProps[sProp]),
                    sortProperty: sProp,
                    headerMenu: oMenu,
                    resizable: true,
                    autoResizable: true,
                    width: (oCss && oCss.width) || "7rem",
                    visible: oRecord["@" + UI_VOC + ".Hidden"] !== true
                });
                oTable.addColumn(oColumn);
                this._aColumnDefs.push({ key: sKey, label: sLabel, path: sProp });
            }.bind(this));
        },

        /** Cell template per column: Sales Order link, date formatting, plain text */
        _createCellTemplate: function (sProp, sEdmType) {
            const sPath = "combinedModel>" + sProp;
            if (sProp === "SalesOrder") {
                return new Link({ text: "{" + sPath + "}", wrapping: false, press: this.onNavToSalesOrder.bind(this) }).addStyleClass("ellipsis");
            }
            if (sProp === "FiscalYearVariant") {
                return new Text({ text: { path: sPath, formatter: this.formatFiscalYearVariant.bind(this) }, wrapping: false });
            }
            if (sEdmType === "Edm.Date" || STRING_DATE_FIELDS.indexOf(sProp) !== -1) {
                return new Text({ text: { path: sPath, formatter: this.formatDateToDDMMYYYY.bind(this) }, wrapping: false });
            }
            return new Text({ text: "{" + sPath + "}", wrapping: false });
        },

        /** Filter control of a property (created from UI.SelectionFields) */
        _getFilterControl: function (sProp) {
            return this.byId(FILTER_ID_PREFIX + sProp);
        },

        /**
         * Value help for a filter property.
         * - Value list of the V4 service (key and description taken from the value list definition)
         * - Distinct values from ZC_OPERATIONAL_REPORT when the property has no usable value list
         * @returns {Promise<{model, collection, key, desc, groupBy}>}
         */
        _getFilterValueHelp: function (sProp) {
            this._mFilterVH = this._mFilterVH || {};
            if (!this._mFilterVH[sProp]) {
                const oPromise = (async function () {
                    if (REPORT_VALUE_HELP_PROPERTIES.indexOf(sProp) !== -1) {
                        return this._getDistinctValueHelp(sProp);
                    }
                    let mInfo;
                    try {
                        mInfo = await this._getMainModel().getMetaModel().requestValueListInfo(REPORT_PATH + "/" + sProp);
                    } catch (e) {
                        return this._getDistinctValueHelp(sProp); // no value list defined
                    }
                    const oInfo = mInfo[""] || mInfo[Object.keys(mInfo)[0]];
                    if (!oInfo || !oInfo.$model || !oInfo.CollectionPath) {
                        return this._getDistinctValueHelp(sProp);
                    }
                    const aParams = oInfo.Parameters || [];
                    const oKeyParam = aParams.find(function (p) {
                        return p.LocalDataProperty && p.LocalDataProperty.$PropertyPath === sProp && /(InOut|Out)$/.test(p.$Type || "");
                    });
                    const oVH = {
                        model: oInfo.$model,
                        collection: oInfo.CollectionPath,
                        key: oKeyParam ? oKeyParam.ValueListProperty : sProp
                    };
                    // description: Common.Text of the key, else first display-only text/name field
                    const oVHMeta = oVH.model.getMetaModel();
                    let sDesc = null;
                    const oText = await oVHMeta.requestObject("/" + oVH.collection + "/" + oVH.key + "@" + COMMON_VOC + ".Text");
                    if (oText && oText.$Path && oText.$Path.indexOf("/") === -1) {
                        sDesc = oText.$Path;
                    }
                    if (!sDesc) {
                        const oDisplay = aParams.find(function (p) {
                            return /DisplayOnly$/.test(p.$Type || "") && /(Text|Name|Description)$/i.test(p.ValueListProperty || "");
                        });
                        sDesc = oDisplay ? oDisplay.ValueListProperty : null;
                    }
                    const aExisting = await this._existingFields(oVH, [oVH.key, sDesc]);
                    if (aExisting.indexOf(oVH.key) === -1) {
                        return this._getDistinctValueHelp(sProp);
                    }
                    oVH.desc = aExisting.indexOf(sDesc) !== -1 ? sDesc : null;
                    const aKeys = await this._entityKeys(oVH);
                    // group to unique values when the field is not the entity key (e.g. Bstkd, StorageLocation)
                    oVH.groupBy = !(aKeys.length === 1 && aKeys[0] === oVH.key);
                    return oVH;
                }.bind(this))();
                oPromise.catch(function () { delete this._mFilterVH[sProp]; }.bind(this));
                this._mFilterVH[sProp] = oPromise;
            }
            return this._mFilterVH[sProp];
        },

        /** Distinct values of a report property (used for Product Hierarchy and fields without value list) */
        _getDistinctValueHelp: function (sProp) {
            if (!this._oDistinctModel) {
                // separate model without autoExpandSelect so $apply=groupby(...) is sent as is
                this._oDistinctModel = new ODataModel({
                    serviceUrl: this._getMainModel().getServiceUrl(),
                    synchronizationMode: "None",
                    operationMode: "Server"
                });
            }
            return { model: this._oDistinctModel, collection: REPORT_PATH.substring(1), key: sProp, desc: null, groupBy: true };
        },

        /** Binding parameters for a value help list */
        _valueHelpParameters: function (oVH) {
            const aFields = [oVH.key].concat(oVH.desc ? [oVH.desc] : []);
            return oVH.groupBy
                ? { $apply: "groupby((" + aFields.join(",") + "))", $orderby: oVH.key }
                : { $select: aFields.join(","), $orderby: oVH.key };
        },

        _loadUserCompanyCodes: async function () {
            let email = "";
            try {
                const oContainer = sap.ui.require("sap/ushell/Container") || (sap.ushell && sap.ushell.Container);
                if (oContainer) {
                    const oUserInfo = await oContainer.getServiceAsync("UserInfo");
                    if (oUserInfo && typeof oUserInfo.getEmail === "function") {
                        email = oUserInfo.getEmail() || "";
                    }
                    if (!email) {
                        const oUser = oContainer.getUser && oContainer.getUser();
                        if (oUser && typeof oUser.getEmail === "function") {
                            email = oUser.getEmail() || "";
                        }
                    }
                }
            } catch (e) {
                Log.warning("Could not determine user e-mail from the shell", e);
            }
            try {
                return await this._fetchCompanyCodesByEmail(email);
            } catch (e) {
                // V2 app stopped here; keep the report usable without the default sales organizations
                Log.error("Company code lookup by e-mail failed", e);
                return [];
            }
        },


        onAfterRendering: function () {
            this._table = this.byId("otcTable");
            this._container = this.byId("tableContainer");

            // If you have a concrete ID, set it here; otherwise we'll auto-detect via DOM.
            this._filterBar = this.byId("smartFilterBar") || this.byId("filterBar");

            // Interaction guard: block recalcs during drag/resize
            this._isInteracting = false;

            // Debounced recalc; skips while interacting
            this._recalcRows = this._debounce(function () {
                if (!this._isInteracting) {
                    this._setMinRowsToFill();
                }
            }.bind(this), 150);

            // Initial run
            this._setMinRowsToFill();

            // Bind after rows render
            if (this._table) {
                this._table.attachEventOnce("rowsUpdated", function () {
                    this._bindHeaderInteractions();
                    this._recalcRows();
                }.bind(this));

                // Post-interaction recalcs
                try {
                    this._table.attachColumnMove(function () {
                        this._isInteracting = false;
                        this._recalcRows();
                    }.bind(this));
                } catch (e) { }
                try {
                    this._table.attachColumnResize(function () {
                        this._isInteracting = false;
                        this._recalcRows();
                    }.bind(this));
                } catch (e) { }
            }

            // Window resize
            this._onWinResize = this._recalcRows.bind(this);
            window.addEventListener("resize", this._onWinResize, { passive: true });

            // Detect filter bar and observe its changes
            this._fbEl = this._getFilterBarElement();
            this._observeFilterBar(this._fbEl);

            // Observe container size changes (robust against layout shifts)
            this._observeContainer();
        },

        // ------------------------------------------------------------------
        // OData V4 helpers
        // ------------------------------------------------------------------

        /** Main OData V4 model (zui_otcoperationalreport) */
        _getMainModel: function () {
            return this.getOwnerComponent().getModel();
        },

        /** Removes OData instance annotations (@odata.etag, @$ui5.* …) from a V4 object */
        _cleanObject: function (o) {
            const r = {};
            Object.keys(o || {}).forEach(function (k) {
                if (k.charAt(0) !== "@") {
                    r[k] = o[k];
                }
            });
            return r;
        },

        /**
         * Reads all entities of a collection from a V4 model.
         * @returns {Promise<object[]>} plain objects
         */
        _readAll: function (oModel, sPath, aFilters, mParameters) {
            const oBinding = oModel.bindList(sPath, undefined, undefined, aFilters || [], mParameters || {});
            return oBinding.requestContexts(0, Infinity).then(function (aContexts) {
                const aData = aContexts.map(function (oCtx) { return this._cleanObject(oCtx.getObject()); }.bind(this));
                oBinding.destroy();
                return aData;
            }.bind(this), function (oError) {
                oBinding.destroy();
                throw oError;
            });
        },

        /**
         * Resolves the V4 value-help service behind a property of ZC_OPERATIONAL_REPORT.
         * @param {string} sLocalProperty property of ZC_OPERATIONAL_REPORT that carries the value list
         * @param {string} [sFallbackCollection] collection name used if the mapping has no CollectionPath
         * @returns {Promise<{model: sap.ui.model.odata.v4.ODataModel, collection: string}>}
         */
        _getValueHelp: function (sLocalProperty, sFallbackCollection) {
            this._mValueHelps = this._mValueHelps || {};
            if (!this._mValueHelps[sLocalProperty]) {
                const oMetaModel = this._getMainModel().getMetaModel();
                const oPromise = oMetaModel.requestValueListInfo(REPORT_PATH + "/" + sLocalProperty)
                    .then(function (mInfo) {
                        const oInfo = mInfo[""] || mInfo[Object.keys(mInfo)[0]];
                        if (!oInfo || !oInfo.$model) {
                            throw new Error("No value list found for " + sLocalProperty);
                        }
                        return {
                            model: oInfo.$model,
                            collection: oInfo.CollectionPath || sFallbackCollection
                        };
                    });
                oPromise.catch(function () {
                    // allow a retry on the next request
                    delete this._mValueHelps[sLocalProperty];
                }.bind(this));
                this._mValueHelps[sLocalProperty] = oPromise;
            }
            return this._mValueHelps[sLocalProperty];
        },

        /**
         * Returns only those fields that exist in the value-help entity
         * (V4 rejects $select / $filter on unknown properties).
         */
        _existingFields: async function (oVH, aFields) {
            const oMetaModel = oVH.model.getMetaModel();
            const aResult = [];
            for (const sField of aFields) {
                if (!sField) {
                    continue;
                }
                const sType = await oMetaModel.requestObject("/" + oVH.collection + "/" + sField + "/$Type");
                if (sType) {
                    aResult.push(sField);
                }
            }
            return aResult;
        },

        /** Key properties of the value-help entity */
        _entityKeys: async function (oVH) {
            const oType = await oVH.model.getMetaModel().requestObject("/" + oVH.collection + "/");
            return (oType && oType.$Key) || [];
        },

        /** Properties (and their Edm types) of the report entity */
        _getReportProperties: async function () {
            if (!this._pReportProperties) {
                this._pReportProperties = this._getMainModel().getMetaModel().requestObject(REPORT_PATH + "/")
                    .then(function (oType) {
                        const m = {};
                        Object.keys(oType || {}).forEach(function (k) {
                            if (k.charAt(0) !== "$" && oType[k] && oType[k].$kind === "Property") {
                                m[k] = oType[k].$Type;
                            }
                        });
                        return m;
                    });
            }
            return this._pReportProperties;
        },

        onSuggest: function (oEvent) {
            const oInput = oEvent.getSource();
            const sId = oInput.getId();

            const sTerm = (oEvent.getParameter("suggestValue") || "").trim();
            if (!sTerm) {
                try {
                    oInput.unbindAggregation("suggestionItems");
                    oInput.destroySuggestionItems();
                } catch (e) { /* nothing bound yet */ }
                return;
            }
            const sProp = oInput.data("property");

            // Debounce to avoid rapid rebinds
            clearTimeout(this._suggestTimers[sId]);
            this._suggestTimers[sId] = setTimeout(async function () {
                try {
                    const oVH = await this._getFilterValueHelp(sProp);
                    oInput.setModel(oVH.model, "vh");
                    oInput.bindAggregation("suggestionItems", {
                        path: "vh>/" + oVH.collection,
                        length: 20, // limit popup size
                        parameters: this._valueHelpParameters(oVH),
                        filters: [new Filter(oVH.key, FilterOperator.Contains, sTerm)],
                        template: new Item({
                            key: "{vh>" + oVH.key + "}",
                            text: oVH.desc
                                ? "{= ${vh>" + oVH.key + "} + ' - ' + (${vh>" + oVH.desc + "} || '') }"
                                : "{vh>" + oVH.key + "}"
                        }),
                        templateShareable: false
                    });
                } catch (e) {
                    Log.error("Suggestion request failed for " + sProp, e);
                }
            }.bind(this), 1);
        },


        onExit: function () {
            // window / DOM observers (from onAfterRendering)
            if (this._onWinResize) {
                window.removeEventListener("resize", this._onWinResize);
                this._onWinResize = null;
            }
            if (this._fbObserver) { try { this._fbObserver.disconnect(); } catch (e) { /* ignore */ } this._fbObserver = null; }
            if (this._fbObserverRO) { try { this._fbObserverRO.disconnect(); } catch (e) { /* ignore */ } this._fbObserverRO = null; }
            if (this._ctObserver) { try { this._ctObserver.disconnect(); } catch (e) { /* ignore */ } this._ctObserver = null; }
            if (this._fbTransitionHandler && this._fbEl) {
                this._fbEl.removeEventListener("transitionend", this._fbTransitionHandler);
                this._fbTransitionHandler = null;
            }
            if (this._docUpHandler) {
                document.removeEventListener("mouseup", this._docUpHandler);
                document.removeEventListener("touchend", this._docUpHandler);
                this._docUpHandler = null;
            }
            Object.keys(this._suggestTimers || {}).forEach(function (k) { clearTimeout(this._suggestTimers[k]); }.bind(this));

            // references
            this.oModel = null;
            this.oSmartVariantManagement = null;
            this.oExpandedLabel = null;
            this.oSnappedLabel = null;
            this.oFilterBar = null;
            this.oTable = null;

            if (PageController.prototype.onExit) {
                PageController.prototype.onExit.apply(this, arguments);
            }
        },

        /** Find the filter bar element reliably (SmartFilterBar/MDC FilterBar/Panel) */
        _getFilterBarElement: function () {
            // Prefer control ID if available
            if (this._filterBar && this._filterBar.getDomRef) {
                var el = this._filterBar.getDomRef();
                if (el) { return el; }
            }

            // DOM-based detection near the table container
            var contEl = this._container && this._container.getDomRef && this._container.getDomRef();
            if (!contEl) { return null; }

            // Common classes used by filter bars/panels
            var selectors = [
                ".sapUiCompSmartFilterBar",  // SmartFilterBar (comp)
                ".sapUiCompFilterBar",       // older comp filter bar
                ".sapUiMDCFilterBar",        // MDC FilterBar
                ".sapMPanel"                 // expandable filter panel
            ];

            var pageContent = contEl.closest(".sapMPageContent") || document.body;
            var candidates = pageContent.querySelectorAll(selectors.join(","));
            var contTop = contEl.getBoundingClientRect().top;

            // Choose the topmost candidate located above the container
            var chosen = null;
            var maxBottom = -Infinity;
            candidates.forEach(function (el) {
                var r = el.getBoundingClientRect();
                // Must be above the table container (typical layout)
                if (r.bottom <= contTop && r.bottom > maxBottom) {
                    maxBottom = r.bottom;
                    chosen = el;
                }
            });

            // If none found above, try immediate previous sibling (common structure)
            if (!chosen && contEl.previousElementSibling) {
                chosen = contEl.previousElementSibling;
            }

            return chosen || null;
        },

        /** Prevent recalcs while user is dragging/resizing columns */
        _bindHeaderInteractions: function () {
            var oTable = this._table;
            if (!oTable) return;

            var tableEl = oTable.getDomRef();
            if (!tableEl) return;

            var hdrEl = tableEl.querySelector(".sapUiTableColHdr");
            if (!hdrEl) return;

            var down = function () { this._isInteracting = true; }.bind(this);
            hdrEl.addEventListener("mousedown", down, { passive: true });
            hdrEl.addEventListener("touchstart", down, { passive: true });

            this._docUpHandler = function () {
                if (this._isInteracting) {
                    this._isInteracting = false;
                    setTimeout(this._recalcRows.bind(this), 0);
                }
            }.bind(this);
            document.addEventListener("mouseup", this._docUpHandler, { passive: true });
            document.addEventListener("touchend", this._docUpHandler, { passive: true });
        },

        /** Observe filter bar collapse/expand and recalc after changes */
        _observeFilterBar: function (fbEl) {
            if (!fbEl) return;

            // 1) Recalc when height-related transition finishes
            this._fbTransitionHandler = function (e) {
                if (e.propertyName === "height" || e.propertyName === "max-height" ||
                    e.propertyName === "padding" || e.propertyName === "transform") {
                    requestAnimationFrame(this._recalcRows.bind(this));
                }
            }.bind(this);
            fbEl.addEventListener("transitionend", this._fbTransitionHandler, { passive: true });

            // 2) MutationObserver to catch attribute/class changes (expanded/collapsed)
            this._fbObserver = new MutationObserver(function (muts) {
                var shouldRecalc = muts.some(function (m) {
                    return m.type === "attributes" && (m.attributeName === "class" || m.attributeName === "style");
                });
                if (shouldRecalc) {
                    requestAnimationFrame(this._recalcRows.bind(this));
                }
            }.bind(this));
            this._fbObserver.observe(fbEl, { attributes: true, attributeFilter: ["class", "style"] });

            // 3) ResizeObserver for direct height changes (no transition)
            if (typeof ResizeObserver !== "undefined") {
                var ro = new ResizeObserver(function () {
                    this._recalcRows();
                }.bind(this));
                ro.observe(fbEl);
                // Store so we can disconnect on exit
                this._fbObserverRO = ro;
            }
        },

        /** Observe container size changes to keep rows in sync */
        _observeContainer: function () {
            var oContainer = this._container;
            if (!oContainer || !oContainer.getDomRef) return;

            var contEl = oContainer.getDomRef();
            if (!contEl || typeof ResizeObserver === "undefined") return;

            this._ctObserver = new ResizeObserver(function () {
                this._recalcRows();
            }.bind(this));
            this._ctObserver.observe(contEl);
        },

        _setMinRowsToFill: function () {
            var oTable = this._table;
            var oContainer = this._container;
            if (!oTable || !oContainer) return;

            var contEl = oContainer.getDomRef();
            var tableEl = oTable.getDomRef();
            if (!contEl || !tableEl) return;

            var rectTop = contEl.getBoundingClientRect().top;
            var viewportH = window.innerHeight || document.documentElement.clientHeight;

            var pageContentEl = contEl.closest(".sapMPageContent");
            var paddingBottom = 0;
            if (pageContentEl) {
                var cs = window.getComputedStyle(pageContentEl);
                paddingBottom = parseInt(cs.paddingBottom || "0", 10);
            }

            // Small safety to avoid extra scrollbar
            var SAFETY = 100;

            // Height available from the top of the container down to the viewport bottom
            var availablePx = Math.max(
                80,
                Math.floor(viewportH - rectTop - paddingBottom - SAFETY)
            );

            // Fix container height so the table area has a stable measurement baseline
            contEl.style.height = availablePx + "px";

            // --- Compute minAutoRowCount to fill the table area ---
            var rowH = oTable.getRowHeight() || 25;

            var hdrEl = tableEl.querySelector(".sapUiTableColHdr");
            var hdrH = hdrEl ? hdrEl.offsetHeight : 0;

            var hsEl = tableEl.querySelector(".sapUiTableHSb"); // horizontal scrollbar
            var hsH = hsEl ? hsEl.offsetHeight : 0;

            // If the filter bar is inside the same container (above the table), subtract its height
            var fbEl = this._fbEl || this._getFilterBarElement();
            var fbH = 0;
            if (fbEl && contEl.contains(fbEl)) {
                fbH = fbEl.offsetHeight || 0;
            }

            // Total vertical space available for rows:
            var rowsAreaPx = availablePx - fbH - hdrH - hsH;
            rowsAreaPx = Math.max(rowH, rowsAreaPx);

            var computed = Math.floor(rowsAreaPx / rowH);
            var finalRows = Math.max(5, Math.min(computed, 300));

            if (typeof oTable.setMinAutoRowCount === "function") {
                oTable.setMinAutoRowCount(finalRows);
            } else if (tableLibrary && tableLibrary.VisibleRowCountMode) {
                oTable.setVisibleRowCountMode(tableLibrary.VisibleRowCountMode.Auto);
                oTable.setMinAutoRowCount(finalRows);
            }

            // Do a precise second pass after UI5 applies the new row count
            oTable.attachEventOnce("rowsUpdated", this._recalcRows.bind(this));
        },

        _debounce: function (fn, delay) {
            var t = null;
            return function () {
                var ctx = this, args = arguments;
                clearTimeout(t);
                t = setTimeout(function () { fn.apply(ctx, args); }, delay);
            };
        },

        /**
         * Company codes assigned to the user's e-mail (ZCDS_OTC_EMAIL).
         * V4: read from the value-help service attached to ZC_OPERATIONAL_REPORT/ProductHierarchy.
         */
        _fetchCompanyCodesByEmail: async function (sEmail) {
            const oVH = await this._getValueHelp(EMAIL_VALUE_LIST_PROPERTY, "ZCDS_OTC_EMAIL");
            let aResults;
            try {
                aResults = await this._readAll(oVH.model, "/" + oVH.collection,
                    [new Filter("EmailAddress", FilterOperator.EQ, sEmail)]);
            } catch (oErr) {
                const sMsg = (oErr && oErr.message) || "Service error";
                throw new Error("Read ZCDS_OTC_EMAIL failed: " + sMsg);
            }

            // Extract company codes (adjust property name if needed)
            let aCodes = (aResults || [])
                .map(function (el) { return el.Companycode || el.CompanyCode || el.BUKRS || el.cc; })
                .filter(function (v) { return v != null && v !== ""; })
                .map(function (v) { return String(v).trim(); });

            // Deduplicate
            aCodes = Array.from(new Set(aCodes));
            return aCodes;
        },

        _registerForP13n: function () {
            const oTable = this.byId("otcTable");

            // one entry per column generated from UI.LineItem (key = column id)
            this.oMetadataHelper = new MetadataHelper((this._aColumnDefs || []).map(function (c) {
                return { key: c.key, label: c.label, path: c.path };
            }));

            Engine.getInstance().register(oTable, {
                helper: this.oMetadataHelper,
                controller: {
                    Columns: new SelectionController({
                        targetAggregation: "columns",
                        control: oTable
                    }),
                    Sorter: new SortController({
                        control: oTable
                    }),
                    Groups: new GroupController({
                        control: oTable
                    }),
                    ColumnWidth: new ColumnWidthController({
                        control: oTable
                    })
                }
            });

            Engine.getInstance().attachStateChange(this.handleStateChange.bind(this));
        },

        openPersoDialog: function (oEvt) {
            this._openPersoDialog(["Columns", "Sorter", "Groups"], oEvt.getSource());
        },

        _openPersoDialog: function (aPanels, oSource) {
            var oTable = this.byId("otcTable");

            Engine.getInstance().show(oTable, aPanels, {
                contentHeight: aPanels.length > 1 ? "50rem" : "35rem",
                contentWidth: aPanels.length > 1 ? "45rem" : "32rem",
                source: oSource || oTable
            });
        },

        _getKey: function (oControl) {
            return this.getView().getLocalId(oControl.getId());
        },


        onOpenColumnsDialog: function () {
            const oTable = this.byId("otcTable");

            // Build model
            const aCols = oTable.getColumns().map(function (oCol, i) {
                return {
                    id: oCol.getId(),
                    text: oCol.getLabel()?.getText?.() || oCol.getHeader()?.getText?.() || ("Column " + (i + 1)),
                    visible: oCol.getVisible(),
                    index: i
                };
            });

            const oModel = new JSONModel({
                cols: aCols,          // keeps current table order
                filterText: ""        // search query
            });

            function getFilteredCols() {
                const data = oModel.getData();
                const q = (data.filterText || "").toLowerCase();
                if (!q) return data.cols;
                return data.cols.filter(c => (c.text || "").toLowerCase().includes(q));
            }

            // Search bar
            const oSearch = new SearchField({
                width: "100%",
                placeholder: "Search columns…",
                liveChange: function (oEvent) {
                    oModel.setProperty("/filterText", oEvent.getParameter("newValue"));
                    rebuildList();
                }
            });

            // List
            const oList = new List({
                mode: mLibrary.ListMode.None
            }).addStyleClass("columnPersoList");
            oList.setModel(oModel);

            // Helpers
            function _getControlsFromItem(oItem) {
                const oHBox = oItem.getContent()[0];
                const oCheckBox = oHBox.getItems()[0];
                const sColId = oCheckBox.getCustomData()[0].getValue();
                const oCol = sap.ui.getCore().byId(sColId);
                return { oCheckBox, oCol };
            }

            // Sync model order from table
            function _syncModelOrderFromTable() {
                const colsInTableOrder = oTable.getColumns().map(function (oCol, iNow) {
                    const id = oCol.getId();
                    const vis = oCol.getVisible();
                    const text = oCol.getLabel()?.getText?.() || oCol.getHeader()?.getText?.() || ("Column " + (iNow + 1));
                    return { id, text, visible: vis, index: iNow };
                });
                oModel.setProperty("/cols", colsInTableOrder);
            }

            // Row factory with arrows grouped to the right

            function createListRow(c) {
                // Arrow group (Up/Down) with the colId bound directly to each button
                const oArrowGroup = new HBox({
                    alignItems: "Center",
                    justifyContent: "End",
                    items: [
                        new Button({
                            icon: "sap-icon://slim-arrow-up",
                            type: "Transparent",
                            tooltip: "Move Up",
                            press: function (e) {
                                const sColId = e.getSource().data("colId");
                                const oCol = sap.ui.getCore().byId(sColId);
                                const iCurTable = oTable.indexOfColumn(oCol);
                                if (iCurTable > 0) {
                                    oTable.removeColumn(oCol);
                                    oTable.insertColumn(oCol, iCurTable - 1);
                                    _syncModelOrderFromTable();
                                    rebuildList();
                                }
                            }
                        }).data("colId", c.id),
                        new Button({
                            icon: "sap-icon://slim-arrow-down",
                            type: "Transparent",
                            tooltip: "Move Down",
                            press: function (e) {
                                const sColId = e.getSource().data("colId");
                                const oCol = sap.ui.getCore().byId(sColId);
                                const iCurTable = oTable.indexOfColumn(oCol);
                                if (iCurTable < oTable.getColumns().length - 1) {
                                    oTable.removeColumn(oCol);
                                    oTable.insertColumn(oCol, iCurTable + 1);
                                    _syncModelOrderFromTable();
                                    rebuildList();
                                }
                            }
                        }).data("colId", c.id)
                    ]
                }).addStyleClass("columnPersoArrowGroup");

                // Row content: use Grid to force 3 real columns
                const oGrid = new Grid({
                    defaultSpan: "L12 M12 S12",
                    hSpacing: 1,
                    vSpacing: 0,
                    content: [
                        // Col 1: CheckBox
                        new CheckBox({
                            selected: !!c.visible,
                            text: "",
                            select: function (oEvent) {
                                const bSel = oEvent.getParameter("selected");
                                const sId = c.id; // keep via closure
                                const oCol = sap.ui.getCore().byId(sId);
                                oCol?.setVisible(bSel);
                                const data = oModel.getData();
                                const rec = data.cols.find(x => x.id === sId);
                                if (rec) rec.visible = bSel;
                            }
                        }).addStyleClass("columnPersoCell")
                            .setLayoutData(new GridData({ span: "L1 M2 S2" })),

                        // Col 2: Label
                        new Text({ text: c.text })
                            .addStyleClass("columnPersoLabel columnPersoCell")
                            .setLayoutData(new GridData({ span: "L9 M7 S6" })),

                        // Col 3: Arrow group (right-aligned column)
                        oArrowGroup.setLayoutData(new GridData({ span: "L2 M3 S4" }))
                    ]
                });

                return new CustomListItem({
                    content: oGrid
                }).addStyleClass("columnPersoRow");
            }

            function rebuildList() {
                oList.destroyItems();
                const aFiltered = getFilteredCols();
                aFiltered.forEach(function (c) {
                    oList.addItem(createListRow(c));
                });
            }

            // Initial render
            rebuildList();

            // Persist state
            function _persistState() {
                const state = oTable.getColumns().map(function (oCol, iNow) {
                    return {
                        id: oCol.getId(),
                        visible: oCol.getVisible(),
                        index: iNow
                    };
                });
                window.localStorage.setItem("OTC_TABLE_PERSO_STATE_CUSTOM", JSON.stringify(state));
            }

            // Hide / Show all
            function _hideAllColumns() {
                oTable.getColumns().forEach(function (oCol) { oCol.setVisible(false); });
                _syncModelOrderFromTable();
                rebuildList();
            }
            function _showAllColumns() {
                oTable.getColumns().forEach(function (oCol) { oCol.setVisible(true); });
                _syncModelOrderFromTable();
                rebuildList();
            }

            // Dialog with styled content
            const oDialog = new Dialog({
                title: "Personalize Columns",
                contentWidth: "44rem",
                content: [
                    new VBox({
                        width: "100%",
                        items: [
                            oSearch,
                            new Toolbar({
                                content: [
                                    new Label({ text: "Columns" }),
                                    new ToolbarSpacer(),
                                    new Button({ text: "Hide All", type: "Transparent", press: _hideAllColumns }),
                                    new Button({ text: "Show All", type: "Transparent", press: _showAllColumns })
                                ]
                            }).addStyleClass("columnPersoToolbar"),
                            oList
                        ]
                    }).addStyleClass("columnPersoDialogContent")
                ],
                buttons: [
                    new Button({
                        text: "Apply",
                        type: "Emphasized",
                        press: function () {
                            _persistState();
                            oDialog.close();
                        }
                    }),
                    new Button({ text: "Cancel", press: function () { oDialog.close(); } })
                ],
                afterClose: function () { oDialog.destroy(); }
            }).addStyleClass("columnPersoDialog");

            oDialog.open();
        },

        handleStateChange: function (oEvt) {
            const oTable = this.byId("otcTable");
            const oState = oEvt.getParameter("state"); // your own state object

            // Reset columns
            oTable.getColumns().forEach(function (oColumn) {
                oColumn.setVisible(false);
                // oColumn.setSortIndicator(CoreLibrary.SortOrder.None);
                oColumn.data("grouped", false);
            });

            // Apply visibility & order
            oState.Columns.forEach(function (oProp, iIndex) {
                const oCol = this.byId(oProp.key);
                if (oCol) {
                    oCol.setVisible(true);
                    oTable.removeColumn(oCol);
                    oTable.insertColumn(oCol, iIndex);
                    // Optional widths
                    const sWidth = oState.ColumnWidth && oState.ColumnWidth[oProp.key];
                    if (sWidth) { oCol.setWidth(sWidth); }
                }
            }.bind(this));

            // Apply sorting via binding (NO flex, NO Engine)
            const aSorter = this.createSorters(oState, /*aExistingSorter*/[]);
            const oBinding = oTable.getBinding("rows");
            if (oBinding) {
                oBinding.sort(aSorter);
            }
        },

        // 2) Your existing helpers are fine; they use standard APIs
        createSorters: function (oState, aExistingSorter) {
            const aSorter = aExistingSorter || [];
            oState.Sorter.forEach(function (oSorter) {
                const sPath = this.oMetadataHelper.getProperty(oSorter.key).path;
                const oExisting = aSorter.find(function (x) { return x.sPath === sPath; });
                if (oExisting) {
                    oExisting.bDescending = !!oSorter.descending;
                } else {
                    aSorter.push(new Sorter(sPath, !!oSorter.descending));
                }
                // Visual indicator only (does not create Flex changes)
                const oCol = this.byId(oSorter.key);
                if (oCol && oSorter.sorted !== false) {
                    oCol.setSortIndicator(oSorter.descending ? CoreLibrary.SortOrder.Descending : CoreLibrary.SortOrder.Ascending);
                }
            }.bind(this));
            return aSorter;
        },

        createFilters: function (oState) {
            const aFilter = [];
            Object.keys(oState.Filter || {}).forEach(function (sFilterKey) {
                const sPath = this.oMetadataHelper.getProperty(sFilterKey).path;
                (oState.Filter[sFilterKey] || []).forEach(function (oCond) {
                    aFilter.push(new Filter(sPath, oCond.operator, oCond.values[0]));
                });
            }.bind(this));
            return aFilter;
        },

        updateColumns: function (oState) {
            const oTable = this.byId("otcTable");
            oTable.getColumns().forEach(function (oColumn) {
                oColumn.setVisible(false);
                oColumn.setSortIndicator(CoreLibrary.SortOrder.None);
                oColumn.data("grouped", false);
            });

            oState.Columns.forEach(function (oProp, iIndex) {
                const oCol = this.byId(oProp.key);
                if (oCol) {
                    oCol.setVisible(true);
                    oTable.removeColumn(oCol);
                    oTable.insertColumn(oCol, iIndex);
                }
            }.bind(this));
        },

        beforeOpenColumnMenu: function (oEvt) {
            const oMenu = this.byId("menu");
            const oColumn = oEvt.getParameter("openBy");
            const oSortItem = oMenu.getQuickActions()[0].getItems()[0];
            const oGroupItem = oMenu.getQuickActions()[1].getItems()[0];

            oSortItem.setKey(this._getKey(oColumn));
            oSortItem.setLabel(oColumn.getHeader().getText());
            oSortItem.setSortOrder(oColumn.getSortIndicator());

            oGroupItem.setKey(this._getKey(oColumn));
            oGroupItem.setLabel(oColumn.getHeader().getText());
            oGroupItem.setGrouped(oColumn.data("grouped"));
        },

        onColumnHeaderItemPress: function (oEvt) {
            const oColumnHeaderItem = oEvt.getSource();
            let sPanel = "Columns";
            if (oColumnHeaderItem.getIcon().indexOf("group") >= 0) {
                sPanel = "Groups";
            } else if (oColumnHeaderItem.getIcon().indexOf("sort") >= 0) {
                sPanel = "Sorter";
            } else if (oColumnHeaderItem.getIcon().indexOf("filter") >= 0) {
                sPanel = "Filter";
            }

            this._openPersoDialog([sPanel]);
        },

        onFilterInfoPress: function (oEvt) {
            this._openPersoDialog(["Filter"], oEvt.getSource());
        },

        onSort: function (oEvt) {
            const oTable = this.byId("otcTable");
            const sAffectedProperty = this._getKey(oEvt.getParameter("column"));
            const sSortOrder = oEvt.getParameter("sortOrder");
            Engine.getInstance().retrieveState(oTable).then(function (oState) {

                //2) Modify the existing personalization state --> clear all sorters before
                oState.Sorter.forEach(function (oSorter) {
                    oSorter.sorted = false;
                });
                oState.Sorter.push({
                    key: sAffectedProperty,
                    descending: sSortOrder === CoreLibrary.SortOrder.Descending
                });

                //3) Apply the modified personalization state to persist it in the VariantManagement
                Engine.getInstance().applyState(oTable, oState);
            });
        },

        onGroup: function (oEvt) {
            const oGroupItem = oEvt.getParameter("item");
            const oTable = this.byId("otcTable");
            const sAffectedProperty = oGroupItem.getKey();

            //1) Retrieve the current personalization state
            Engine.getInstance().retrieveState(oTable).then(function (oState) {

                //2) Modify the existing personalization state --> clear all groupings before
                oState.Groups.forEach(function (oSorter) {
                    oSorter.grouped = false;
                });

                if (oGroupItem.getGrouped()) {
                    oState.Groups.push({
                        key: sAffectedProperty
                    });
                }

                //3) Apply the modified personalization state to persist it in the VariantManagement
                Engine.getInstance().applyState(oTable, oState);
            });
        },

        onColumnMove: function (oEvt) {
            const oDraggedColumn = oEvt.getParameter("draggedControl");
            const oDroppedColumn = oEvt.getParameter("droppedControl");

            if (oDraggedColumn === oDroppedColumn) {
                return;
            }

            const oTable = this.byId("otcTable");
            const sDropPosition = oEvt.getParameter("dropPosition");
            const iDraggedIndex = oTable.indexOfColumn(oDraggedColumn);
            const iDroppedIndex = oTable.indexOfColumn(oDroppedColumn);
            const iNewPos = iDroppedIndex + (sDropPosition == "Before" ? 0 : 1) + (iDraggedIndex < iDroppedIndex ? -1 : 0);
            const sKey = this._getKey(oDraggedColumn);

            Engine.getInstance().retrieveState(oTable).then(function (oState) {

                const oCol = oState.Columns.find(function (oColumn) {
                    return oColumn.key === sKey;
                }) || {
                    key: sKey
                };
                oCol.position = iNewPos;

                Engine.getInstance().applyState(oTable, {
                    Columns: [oCol]
                });
            });
        },

        onColumnResize: function (oEvt) {
            const oColumn = oEvt.getParameter("column");
            const sWidth = oEvt.getParameter("width");
            const oTable = this.byId("otcTable");

            const oColumnState = {};
            oColumnState[this._getKey(oColumn)] = sWidth;

            Engine.getInstance().applyState(oTable, {
                ColumnWidth: oColumnState
            });
        },

        onClearFilterPress: function (oEvt) {
            const oTable = this.byId("otcTable");
            Engine.getInstance().retrieveState(oTable).then(function (oState) {
                for (var sKey in oState.Filter) {
                    oState.Filter[sKey].map((condition) => {
                        condition.filtered = false;
                    });
                }
                Engine.getInstance().applyState(oTable, oState);
            });
        },

        extractData: function (oRowContext, oColumn) {
            const oValue = oRowContext.getProperty(oColumn.getSortProperty());
            return oColumn.__type ? oColumn.__type.formatValue(oValue, "string") : oValue;
        },

        onCopy: function (oEvent) {
            MessageToast.show("Selection copied to clipboard");
        },

        onNavToSalesOrder: function (oEvent) {
            const sSalesOrder = oEvent.getSource().getBindingContext("combinedModel").getProperty("SalesOrder");

            const xnav = sap.ushell?.Container?.getService("CrossApplicationNavigation");
            const appStateService = sap.ushell?.Container?.getService("AppState");

            const oSFB = this.byId("smartFilterBar");
            const oFilterData = oSFB?.getFilterData ? oSFB.getFilterData() : this._collectUiState().filterData;

            let sAppStateKey;
            if (appStateService) {
                const oAppState = appStateService.createEmptyAppState(this.getOwnerComponent());
                oAppState.setData({ filterData: oFilterData });
                sAppStateKey = oAppState.save(); // returns key
            }

            if (xnav) {
                xnav.toExternal({
                    target: { semanticObject: "SalesOrder", action: "change" },
                    params: {
                        SalesOrder: sSalesOrder,
                        "sap-ushell-navmode": "explace",
                        ...(sAppStateKey ? { "sap-iapp-state": sAppStateKey } : {})
                    }
                }); // same tab
            } else {
                // Fallback
                const finalUrl = window.location.href.split("#")[0];
                location.assign(finalUrl + `#SalesOrder-change?SalesOrder=${encodeURIComponent(sSalesOrder)}${sAppStateKey ? "&sap-iapp-state=" + sAppStateKey : ""}`);
            }
        },


        _collectUiState: function () {
            const oSFB = this.byId("smartFilterBar");
            const oTable = this.byId("otcTable");

            // Filters (SmartFilterBar or custom)
            let filterData = null;
            if (oSFB?.getFilterData) {
                filterData = oSFB.getFilterData(); // complete payload
            } else {
                filterData = {
                    SalesOrder: this.byId("inpSalesOrder")?.getValue(),
                    Customer: this.byId("inpCustomer")?.getValue(),
                    DateFrom: this.byId("dpFrom")?.getDateValue(),
                    DateTo: this.byId("dpTo")?.getDateValue()
                };
            }

            // Sorters (optional)
            let sorters = [];
            try {
                const oBinding = oTable?.getBinding("items");
                sorters = oBinding?.aSorters?.map(s => ({
                    path: s.sPath,
                    descending: s.bDescending
                })) || [];
            } catch (e) { }

            // Selected row keys (optional)
            let selectedKeys = [];
            try {
                const aItems = oTable?.getSelectedItems?.() || [];
                selectedKeys = aItems.map(it => it.getBindingContext("combinedModel")?.getPath());
            } catch (e) { }

            // Scroll position (optional; works for growing lists)
            let scrollTop = 0;
            try {
                const dom = oTable.getDomRef();
                scrollTop = dom?.querySelector?.(".sapMListUl")?.scrollTop || 0;
            } catch (e) { }

            return { filterData, sorters, selectedKeys, scrollTop };
        },

        _restoreFromAppState: async function () {
            try {
                const appStateService = sap.ushell?.Container?.getService("AppState");
                if (!appStateService) return;

                const startupParams = this.getOwnerComponent().getComponentData()?.startupParameters || {};
                const sKey = startupParams["sap-iapp-state"]?.[0];
                if (!sKey) return;

                const oAppState = await appStateService.getAppState(this.getOwnerComponent(), sKey);
                const oData = oAppState?.getData?.();
                if (!oData?.filterData) return;

                // set the generated filter controls from the saved values
                (this._aFilterDefs || []).forEach(function (def) {
                    const oCtrl = this.byId(def.id);
                    const v = oData.filterData[def.property];
                    if (oCtrl && v !== undefined && v !== null && v !== "" && oCtrl.setValue) {
                        oCtrl.setValue(String(v));
                    }
                }.bind(this));
                Log.info("Filters restored via AppState.");
            } catch (e) {
                Log.warning("AppState restore failed", e);
            }
        },


        fetchData: function () {
            const aData = (this.oFilterBar?.getAllFilterItems?.() || []).reduce((aResult, oFilterItem) => {
                try {
                    const oControl = oFilterItem.getControl();
                    const sField = oFilterItem.getName();
                    if (!sField || !oControl) return aResult;

                    const sType = oControl?.getMetadata?.().getName();

                    switch (sType) {
                        case "sap.m.MultiInput":
                            const aTokens = oControl.getTokens().map(t => ({
                                value: t.getKey() || t.getText(),
                                meta: t.data?.("filterConfig") || null
                            })).filter(t => t.value);

                            if (aTokens.length) {
                                aResult.push({
                                    persistencyKey: oFilterItem.getPersistencyKey?.() || sField,
                                    groupName: oFilterItem.getGroupName(),
                                    fieldName: sField,
                                    fieldData: aTokens
                                });
                            }
                            break;

                        case "sap.m.DateRangeSelection":
                            const oFrom = oControl.getDateValue();
                            const oTo = oControl.getSecondDateValue();

                            if (oFrom || oTo) {
                                aResult.push({
                                    persistencyKey: oFilterItem.getPersistencyKey?.() || sField,
                                    groupName: oFilterItem.getGroupName(),
                                    fieldName: sField,
                                    fieldData: {
                                        from: oFrom ? [
                                            oFrom.getFullYear(),
                                            String(oFrom.getMonth() + 1).padStart(2, "0"),
                                            String(oFrom.getDate()).padStart(2, "0")
                                        ].join("-") : null,
                                        to: oTo ? [
                                            oTo.getFullYear(),
                                            String(oTo.getMonth() + 1).padStart(2, "0"),
                                            String(oTo.getDate()).padStart(2, "0")
                                        ].join("-") : null
                                    }
                                });
                            }
                            break;

                        // Add more control types here if needed
                    }
                } catch (e) {
                    console.error("fetchData error for item:", oFilterItem, e);
                }
                return aResult;
            }, []);

            try {
                const oTable = this.byId("otcTable");
                if (oTable) {
                    const aCols = oTable.getColumns().map((col, idx) => {
                        const sKey = col.data?.("p13nKey") || col.getId();
                        return {
                            key: sKey,                      // stable key (prefer your p13nKey)
                            id: col.getId(),                // fallback
                            order: idx,                     // current index
                            visible: col.getVisible(),      // visibility
                            width: col.getWidth() || null,  // e.g., "7rem" / "120px"
                            sort: col.getSorted() ? (col.getSortOrder && col.getSortOrder()) : null // optional
                        };
                    });

                    aData.push({
                        persistencyKey: "otcTable.columns", // your fixed key for columns state
                        fieldName: "__columns__",           // synthetic name to identify this block
                        fieldData: {
                            fixedColumnCount: oTable.getFixedColumnCount?.() || 0,
                            columns: aCols
                        }
                    });
                }
            } catch (e) {
                console.warn("fetchData: could not capture table columns", e);
            }
            try {
                console.info("Variant fetchData ->", JSON.parse(JSON.stringify(aData)));
            } catch (e) {
                console.info("Variant fetchData ->", aData);
            }


            return aData;
        },
        applyData: function (aData) {
            try { console.info("Variant applyData -> received:", JSON.parse(JSON.stringify(aData))); } catch (e) { console.info("Variant applyData ->", aData); }

            const aAllItems = this.oFilterBar?.getAllFilterItems?.() || [];

            // Step 1: Clear all controls
            aAllItems.forEach(oFilterItem => {
                const oControl = oFilterItem.getControl();
                const sType = oControl?.getMetadata?.().getName();

                switch (sType) {
                    case "sap.m.MultiInput":
                        oControl.removeAllTokens();
                        break;

                    case "sap.m.DateRangeSelection":
                        oControl.setDateValue(null);
                        oControl.setSecondDateValue(null);
                        break;

                    // Add more control types here if needed
                }
            });

            // Step 2: Apply new data
            (aData || []).forEach(function (entry) {
                try {
                    if(entry.fieldName === "__column__" || entry.persistencyKey === "otcTable.columns") {
                        return;
                    }
                    const oControl = this.oFilterBar?.determineControlByName(entry.fieldName, entry.groupName);
                    if (!oControl) return;

                    const sType = oControl?.getMetadata?.().getName();

                    switch (sType) {
                        case "sap.m.MultiInput":
                            const mSeen = {};
                            (entry.fieldData || []).forEach(function (tokenEntry) {
                                const sVal = tokenEntry?.value || tokenEntry;
                                if (!sVal || mSeen[sVal]) return;
                                mSeen[sVal] = true;

                                const oToken = new Token({ key: sVal, text: sVal });
                                if (tokenEntry.meta) {
                                    oToken.data("filterConfig", tokenEntry.meta);
                                }
                                oControl.addToken(oToken);
                            });
                            break;

                        case "sap.m.DateRangeSelection":
                            const sFrom = entry.fieldData?.from;
                            const sTo = entry.fieldData?.to;
                            const parseLocalDate = function (sDate) {
                            if (!sDate) return null;
                            if (/^\d{4}-\d{2}-\d{2}$/.test(sDate)) {
                                const aParts = sDate.split("-");
                                return new Date(
                                    Number(aParts[0]),
                                    Number(aParts[1]) - 1,
                                    Number(aParts[2])
                                );
                            }
                            return null;
                        };
                        const dFrom = parseLocalDate(sFrom);
                        const dTo = parseLocalDate(sTo);
                        oControl.setDateValue(dFrom);
                        oControl.setSecondDateValue(dTo);
                        // oControl.setDateValue(parseLocalDate(sFrom));
                        // oControl.setSecondDateValue(parseLocalDate(sTo));
                        break;

                        // Add more control types here if needed
                    }
                } catch (e) {
                    console.error("applyData error for entry:", entry, e);
                }
            }, this);

            try {
                const oTable = this.byId("otcTable");
                if (oTable) {
                    const oColsEntry = (aData || []).find(e => e.fieldName === "__columns__" || e.persistencyKey === "otcTable.columns");
                    if (oColsEntry && oColsEntry.fieldData && Array.isArray(oColsEntry.fieldData.columns)) {
                        const aSaved = oColsEntry.fieldData.columns;

                        // Build lookup by key/id
                        const aCurrentCols = oTable.getColumns();
                        const mByKey = {};
                        aCurrentCols.forEach(col => {
                            const key = col.data?.("p13nKey") || col.getId();
                            mByKey[key] = col;
                            mByKey[col.getId()] = col; // also index by id
                        });

                        // 1) Reorder columns to saved order
                        // Sort by saved 'order' and insert in that sequence
                        const aOrder = aSaved.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
                        aOrder.forEach(function (saved, idx) {
                            const col = mByKey[saved.key] || mByKey[saved.id];
                            if (col) {
                                // Move column to desired index: remove + insert
                                oTable.removeColumn(col);
                                oTable.insertColumn(col, idx);
                            }
                        });

                        // 2) Apply visible + width + (optional) sort
                        aSaved.forEach(function (saved) {
                            const col = mByKey[saved.key] || mByKey[saved.id];
                            if (!col) return;

                            if (typeof saved.visible === "boolean") {
                                col.setVisible(saved.visible);
                            }
                            if (saved.width) {
                                col.setWidth(saved.width); // e.g., "7rem" / "120px"
                            }
                        });

                        // 3) Apply fixed column count (freeze)
                        if (typeof oColsEntry.fieldData.fixedColumnCount === "number") {
                            oTable.setFixedColumnCount(oColsEntry.fieldData.fixedColumnCount);
                        }

                        // 4) (Optional) Apply primary sort (one column)
                        const oSorted = aSaved.find(s => s.sort === tableLibrary.SortOrder.Ascending || s.sort === tableLibrary.SortOrder.Descending);
                        if (oSorted) {
                            const col = mByKey[oSorted.key] || mByKey[oSorted.id];
                            if (col) {
                                // Ensure menu sort reflects UI; use table.sort API
                                oTable.sort(col, oSorted.sort); // Ascending / Descending
                            }
                        }
                    }
                }
            } catch (e) {
                console.warn("applyData: could not apply table columns", e);
            }
            // this._updateLabelsAndTable();
        },

        getFiltersWithValues: function () {
            return (this.oFilterBar?.getFilterGroupItems?.() || []).filter(oFilterGroupItem => {
                const oControl = oFilterGroupItem.getControl();
                const sType = oControl?.getMetadata?.().getName();

                switch (sType) {
                    case "sap.m.MultiInput":
                        return oControl.getTokens().length > 0;

                    case "sap.m.DateRangeSelection":
                    case "sap.ui.unified.DateRangeSelection":
                        return !!oControl.getDateValue() || !!oControl.getSecondDateValue();

                    default:
                        return false;
                }
            });
        },

        onAfterVariantLoad: function () {
            // this._updateLabelsAndTable();
            const oSVM = this.getView().byId("svm");
            const sCurrentVariantKey = oSVM?.getCurrentVariantId?.();

            if (!sCurrentVariantKey || sCurrentVariantKey === "") {
                // Standard variant selected — clear table
                const oTable = this.getView().byId("otcTable");
                if (oTable) {
                    oTable.unbindRows();
                    // oTable.setShowOverlay(true);
                }
                // this._updateLabelsAndTable();
            } else {
                // Custom variant selected — run report
                this.onGoToReport();
                // this._updateLabelsAndTable();
            }
        },

        getFormattedSummaryText: function () {
            var aFiltersWithValues = this.oFilterBar.retrieveFiltersWithValues();

            if (aFiltersWithValues.length === 0) {
                return "No filters active";
            }

            if (aFiltersWithValues.length === 1) {
                return aFiltersWithValues.length + " filter active: " + aFiltersWithValues.join(", ");
            }

            return aFiltersWithValues.length + " filters active: " + aFiltersWithValues.join(", ");
        },

        onCreationDateChange: function (oEvent) {
            const oDRS = oEvent.getSource();
            const d1 = oDRS.getDateValue();
            const d2 = oDRS.getSecondDateValue();
            if (d1 && d2 && d1 > d2) {
                // swap if user inverted
                oDRS.setDateValue(d2);
                oDRS.setSecondDateValue(d1);
            }
        },

        onFilterChange: function () {
            // "Clear" of the filter bar: empty every generated filter field
            (this._aFilterDefs || []).forEach(function (def) {
                const oCtrl = this.byId(def.id);
                if (!oCtrl) { return; }
                if (oCtrl.removeAllTokens) {
                    oCtrl.removeAllTokens();
                }
                if (oCtrl.setValue) {
                    oCtrl.setValue("");
                }
            }.bind(this));
        },


        onOpenColumnSelector: function () {
            if (!this._oColumnDialog) {
                this._oColumnDialog = new Dialog({
                    title: "Select Columns for Grouping",
                    content: new MultiComboBox("columnSelector", {
                        items: [
                            new Item({ text: "Sold To Party", key: "SoldTo" }),
                            new Item({ text: "Region", key: "Region" }),
                            new Item({ text: "Material", key: "Material" }),
                            new Item({ text: "Material Group", key: "MaterialGroup" }),
                            new Item({ text: "Service Render Date", key: "service_render_date" }),
                            new Item({ text: "Plant", key: "Plant" }),
                            // Add more columns as needed
                        ]
                    }),
                    beginButton: new Button({
                        text: "OK",
                        press: () => {
                            const selectedKeys = sap.ui.getCore().byId("columnSelector").getSelectedKeys();
                            this._oColumnDialog.close();
                            this.onGenerateSubtotals(selectedKeys);
                        }
                    }),
                    endButton: new Button({
                        text: "Cancel",
                        press: () => this._oColumnDialog.close()
                    })
                });
                this.getView().addDependent(this._oColumnDialog);
            }
            this._oColumnDialog.open();
        },

        formatFiscalYearVariant: function (v) {
        if (!v) {
            return "";
        }
    
        v = String(v).trim();
    
        // if value is 00000000 return as it is
        if (v === "00000000") {
            return "";
        }
    
        // if value is YYYYMMDD convert to MM/DD/YYYY
        if (/^\d{8}$/.test(v)) {
            const y = v.substring(0, 4);
            const m = v.substring(4, 6);
            const d = v.substring(6, 8);

            if(m === "00" || d === "00") {
                return "";
            }
            return m + "/" + d + "/" + y;
        }
    
        return v;
    },

        onExportToExcel: function () {
            const oTable = this.byId("otcTable");
            if (!oTable) {
                MessageBox.error("Table not found.");
                return;
            }

            // Your data model at root
            const oCombinedModel = this.getView().getModel("combinedModel");
            if (!oCombinedModel) {
                MessageBox.error("combinedModel not found on the view.");
                return;
            }

            const EdmType = exportLibrary.EdmType;

            // -------------------------
            // 1) Collect table data (selected rows else all visible)
            // -------------------------
            let aSelectedData = (function collectSelectedData(oTbl, sModelName) {
                // sap.m.Table
                if (oTbl.isA("sap.m.Table")) {
                    const aSelItems = oTbl.getSelectedItems ? oTbl.getSelectedItems() : [];
                    const aSel = aSelItems
                        .map(function (oItem) {
                            const oCtx = oItem.getBindingContext(sModelName);
                            return oCtx ? oCtx.getObject() : null;
                        })
                        .filter(Boolean);

                    if (aSel.length > 0) return aSel;

                    const oBind = oTbl.getBinding("items");
                    if (!oBind) return [];
                    const aCtx = oBind.getContexts(0, oBind.getLength());
                    return aCtx.map((c) => (c ? c.getObject() : null)).filter(Boolean);
                }

                // sap.ui.table.Table
                if (oTbl.isA("sap.ui.table.Table")) {
                    const aSelIdx = oTbl.getSelectedIndices ? oTbl.getSelectedIndices() : [];
                    const aSel = [];

                    for (let i = 0; i < aSelIdx.length; i++) {
                        const idx = aSelIdx[i];
                        const oCtx = oTbl.getContextByIndex && oTbl.getContextByIndex(idx);
                        if (oCtx) aSel.push(oCtx.getObject());
                    }

                    if (aSel.length > 0) return aSel;

                    const oBind = oTbl.getBinding("rows");
                    if (!oBind) return [];
                    const aCtx = oBind.getContexts(0, oBind.getLength());
                    return aCtx.map((c) => (c ? c.getObject() : null)).filter(Boolean);
                }

                return [];
            })(oTable, "combinedModel");

            // -------------------------
            // 2) If subtotal active, export full model data (so subtotal rows also go)
            // -------------------------
            const aAllModelData = oCombinedModel.getProperty("/") || [];
            const bSubtotalActive =
                Array.isArray(aAllModelData) &&
                aAllModelData.some((r) => r && (r.isSubtotal === true || r.isSubTotal === true));

            if (bSubtotalActive) {
                aSelectedData = aAllModelData;
            }

            if (!aSelectedData || aSelectedData.length === 0) {
                MessageBox.warning("No data available to export.");
                return;
            }

            // -------------------------
            // Helpers
            // -------------------------
            const getColumnLabel = function (oCol) {
                let sLabel = "";
                const oLabel = oCol.getLabel && oCol.getLabel();
                if (oLabel) {
                    if (oLabel.getText) sLabel = oLabel.getText();
                    else if (oLabel.getTitle) sLabel = oLabel.getTitle();
                }
                if (!sLabel) sLabel = (oCol.getName && oCol.getName()) || oCol.getId();
                return sLabel;
            };

            const getPropertyPath = function (oCol) {
                const oTpl = oCol.getTemplate && oCol.getTemplate();
                if (!oTpl) return (oCol.getSortProperty && oCol.getSortProperty()) || null;

                const candidates = ["text", "value", "title", "number"];
                for (let i = 0; i < candidates.length; i++) {
                    const sName = candidates[i];

                    const oBinding = oTpl.getBinding && oTpl.getBinding(sName);
                    if (oBinding && oBinding.getPath) return oBinding.getPath();

                    const oInfo = oTpl.getBindingInfo && oTpl.getBindingInfo(sName);
                    if (oInfo && oInfo.parts && oInfo.parts.length > 0) return oInfo.parts[0].path || null;
                    if (oInfo && oInfo.path) return oInfo.path;
                }

                return (oCol.getSortProperty && oCol.getSortProperty()) || null;
            };

            const normalizePath = function (s) {
                if (!s) return "";
                return String(s).replace(/^.*>/, "").trim(); // remove model prefix like combinedModel>
            };

            // ✅ supports: Date object / ISO string / "Tue Feb..." string / "YYYYMMDD" like 20260202
            const formatDateOnly = function (v) {
                if (!v || v === "00000000") return "";

                const s = String(v).trim();

                if(s === "00000000") {
                    return "";
                }
                // Handle YYYYMMDD (example: 20260202)
                if (/^\d{8}$/.test(s)) {
                    const yyyy = s.substring(0, 4);
                    const mm = s.substring(4, 6);
                    const dd = s.substring(6, 8);

                    if(mm === "00" || dd === "00") {
                        return "";
                    }
                    return mm + "/" + dd + "/" + yyyy;
                }

                const d = new Date(s);
                if (isNaN(d.getTime())) return "";

                const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
                const dd = String(d.getUTCDate()).padStart(2, "0");
                const yyyy = d.getUTCFullYear();
                return mm + "/" + dd + "/" + yyyy;
            };

            // For Excel repair issue: remove control chars; keep types stable
            const sanitizeCellValue = function (v) {
                if (v === null || v === undefined) return "";
                if (typeof v === "number") return Number.isFinite(v) ? v : "";
                if (v instanceof Date) return formatDateOnly(v);
                try {
                    return String(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").trim();
                } catch (e) {
                    return "";
                }
            };

            // -------------------------
            // 3) Column config (from visible columns)
            // -------------------------
            const aVisibleCols = oTable.getColumns().filter((oCol) => oCol.getVisible());

            const isDateField = function (prop) {
                if (!prop) return false;

                // remove model prefix like combinedModel>
                const p = normalizePath(prop);

                // remove underscores + lowercase everything
                const normalized = String(p)
                    .replace(/_/g, "")
                    .toLowerCase();

                const dateFields = [
                    "deliverydate",
                    "creationdate",
                    "materialavailabilitydate",
                    "servicerenderdate",
                    "goodsreceiptdate",
                    "fiscalyearvariant",
                    "documentdate",
                    "etacustomerdate",
                    "etddate",
                    "goodsissuedate",
                    "billeddate"
                ];

                return dateFields.indexOf(normalized) !== -1;
            };

            // Numbers that must be exported as NUMBER (so no green triangle)
            // ✅ Put only real numeric fields here (IDs like SoldTo/Plant should stay STRING if they can have leading zeros)
            const aNumberFields = [
                "SalesOrder",
                "OrderQuantity",
                "LineItemNetValue",
                "LineItemNetPrice",
                "BOMHeaderPrice",
                "BOMComponentTotal",
                "CustomExpectedPrice",
                "UnconfirmedQty",
                "Confirmed_qunatity",
                "GoodsReceiptQuantity",
                "DeliveryQty",
                "ShippedQty",
                "SoldTo",
                "NetOrderValue",
                "DistributionChannel",
                "UnderlyingPurchaseOrderItem",
                "SortZTAP",
                "CustomerGroup",
                "StatusCriticality",
                "ShipNotBilledCriticality",
                "CustomerExpectedPrice"
            ];

            // Numeric but NO decimals
            const aNoDecimalFields = ["OrderQuantity", "GoodsReceiptQuantity", "DeliveryQty", "ShippedQty"];

            const aCols = [];

            aVisibleCols.forEach(
                function (oCol) {
                    const label = getColumnLabel(oCol);
                    const propertyRaw = getPropertyPath(oCol);
                    if (!propertyRaw) return;

                    const pNorm = normalizePath(propertyRaw);

                    const oColDef = {
                        label: label,
                        property: propertyRaw
                    };

                    // Date columns: force string so Excel shows exactly MM/DD/YYYY
                    // if (aDateFields.indexOf(pNorm) !== -1) {
                    //     oColDef.type = EdmType.String;
                    // }
                    if (!isDateField(propertyRaw)) {
                        oColDef.type = EdmType.String;
                    }

                    // Number columns (prevents green triangles + makes sorting in Excel correct)
                    if (aNumberFields.indexOf(pNorm) !== -1) {
                        oColDef.type = EdmType.Number;
                    }

                    // No-decimal numeric
                    if (aNoDecimalFields.indexOf(pNorm) !== -1) {
                        oColDef.type = EdmType.Number;
                        oColDef.scale = 0;
                    }

                    aCols.push(oColDef);
                }.bind(this)
            );

            if (aCols.length === 0) {
                MessageBox.warning("No visible columns with a resolvable binding path to export.");
                return;
            }

            // -------------------------
            // 4) Build export data (IMPORTANT: force convert DeliveryDate "YYYYMMDD" too)
            // -------------------------
            const aExportData = (aSelectedData || []).map(function (r) {
                const o = Object.assign({}, r);

                // ✅ FORCE date formatting (covers the real issue: DeliveryDate = "20260202")
                // o.DeliveryDate = formatDateOnly(o.DeliveryDate);
                // o.CreationDate = formatDateOnly(o.CreationDate);
                // o.Material_Availability_Date = formatDateOnly(o.Material_Availability_Date);
                // o.Service_render_date = formatDateOnly(o.Service_render_date);
                // o.GoodsReceiptDate = formatDateOnly(o.GoodsReceiptDate);
                Object.keys(o).forEach(function (key) {
                    if (isDateField(key)) {
                        o[key] = formatDateOnly(o[key]);
                    }
                });

                // ✅ Force numeric typing so Excel doesn't treat numbers as text (green triangle)
                aNumberFields.forEach(function (k) {
                    if (o[k] === null || o[k] === undefined || o[k] === "") return;
                    const n = Number(String(o[k]).replace(/,/g, ""));
                    o[k] = Number.isFinite(n) ? n : "";
                });

                // ✅ Remove decimals where needed
                aNoDecimalFields.forEach(function (k) {
                    if (o[k] === null || o[k] === undefined || o[k] === "") return;
                    const n = Number(String(o[k]).replace(/,/g, ""));
                    o[k] = Number.isFinite(n) ? Math.trunc(n) : "";
                });

                // ✅ Sanitize strings to avoid Excel "repair" popup
                Object.keys(o).forEach(function (k) {
                    // keep numbers as numbers
                    if (typeof o[k] === "number") return;
                    o[k] = sanitizeCellValue(o[k]);
                });

                return o;
            });

            // -------------------------
            // 5) Export
            // -------------------------
            const oSheet = new Spreadsheet({
                workbook: { columns: aCols },
                dataSource: aExportData,
                fileName: "OTCReport.xlsx",
                worker: false
            });

            oSheet
                .build()
                .finally(function () {
                    oSheet.destroy();
                });
        },

        _onTableSort: function (oEvent) {
            // Works for sap.ui.table.Table "sort" event
            const oColumn = oEvent.getParameter("column");
            const sOrder = oEvent.getParameter("sortOrder"); // "Ascending" / "Descending"
            const bDesc = sOrder === CoreLibrary.SortOrder.Descending;

            // IMPORTANT: use sortProperty if present; else fallback to column id
            const sPath = (oColumn && oColumn.getSortProperty && oColumn.getSortProperty()) || "";

            console.log("[SORT] triggered:", { sPath, sOrder, bDesc });

            // store last sort info
            this._lastSortPath = sPath;
            this._lastSortDesc = bDesc;

            // apply immediately (so your code controls sorting consistently)
            const oTable = this.byId("otcTable");
            const oBinding = oTable && oTable.getBinding("rows");
            if (oBinding && sPath) {
                oBinding.sort(new Sorter(sPath, bDesc));
            }
        },

        _reapplyLastSort: function () {
            const oTable = this.byId("otcTable");
            const oBinding = oTable && oTable.getBinding("rows");
            if (!oBinding) return;

            if (!this._lastSortPath) {
                console.log("[SORT] No previous sort to reapply.");
                return;
            }

            console.log("[SORT] Reapplying:", this._lastSortPath, "desc:", this._lastSortDesc);
            oBinding.sort(new Sorter(this._lastSortPath, this._lastSortDesc));
        },

        _getRowKey: function (oRowObj) {
            // ✅ Put your real unique keys here (must uniquely identify a row)
            // Example: SalesOrder + SalesOrderItem is usually unique
            const so = oRowObj?.SalesOrder ?? "";
            const soi = oRowObj?.SalesOrderItem ?? "";
            return so + "|" + soi;
        },

        _buildSelKey: function (o) {
            return String(o.SalesOrder) + "|" + String(o.SalesOrderItem);
        },

        _restoreSelection: function (aSelKeys) {

            const oTable = this.getView().byId("otcTable");
            if (!oTable || !Array.isArray(aSelKeys) || !aSelKeys.length) {
                return;
            }

            const oBind = oTable.getBinding("rows");
            if (!oBind) {
                return;
            }

            // Clear old selection
            oTable.clearSelection();

            const mKeys = new Set(aSelKeys);
            const aContexts = oBind.getContexts(0, oBind.getLength());

            for (let i = 0; i < aContexts.length; i++) {

                const oContext = aContexts[i];
                if (!oContext) {
                    continue;
                }

                const oObj = oContext.getObject();
                if (!oObj) {
                    continue;
                }

                // IMPORTANT: must match your stored key logic
                // const sKey = String(oObj.SalesOrder) + "|" + String(oObj.SalesOrderItem);
                const sKey = this._buildSelKey(oObj);
                if (mKeys.has(sKey)) {
                    oTable.addSelectionInterval(i, i);
                }
            }

            // Optional: keep first selected row visible
            const aSelected = oTable.getSelectedIndices();
            if (aSelected.length > 0) {
                oTable.setFirstVisibleRow(Math.max(0, aSelected[0] - 2));
            }
        },

        onGenerateSubtotals: function (aSelectedColumns) {
            const oCombinedModel = this.getView().getModel("combinedModel");
            const aData = oCombinedModel.getProperty("/") || [];

            if (!Array.isArray(aSelectedColumns) || aSelectedColumns.length === 0) {
                MessageBox.warning("Please select at least one column");
                return;
            }

            // Build grouped subtotals
            const baseRows = aData.filter(r => !r.isSubtotal);
            const groupedData = {};
            baseRows.forEach(item => {
                const key = aSelectedColumns.map(col => (item[col] ?? "")).join("|");
                if (!groupedData[key]) {
                    groupedData[key] = {
                        rows: [],
                        subtotalQty: 0,
                        subtotalValue: 0,
                        groupValues: aSelectedColumns.reduce((acc, col) => {
                            acc[col] = item[col] ?? "";
                            return acc;
                        }, {})
                    };
                }
                const group = groupedData[key];
                group.rows.push(item);
                const qty = Number(item.OrderQuantity);
                const val = Number(item.LineItemNetValue);
                group.subtotalQty += Number.isFinite(qty) ? qty : 0;
                group.subtotalValue += Number.isFinite(val) ? val : 0;
            });

            // Build a display string from only the selected grouping fields
            const buildSubtotalDisplay = (groupValues) => {
                // e.g., "Material: MAT-100 | Plant: P001"
                return aSelectedColumns
                    .map(col => `${col}: ${groupValues[col] ?? ""}`)
                    .join(" | ");
            };

            const finalArray = [];
            Object.keys(groupedData).forEach(key => {
                const group = groupedData[key];

                // Create subtotal row
                const subtotalRow = {
                    isSubtotal: true,
                    // A clean “Subtotal” label + only selected fields
                    subtotalText: `Subtotal • ${buildSubtotalDisplay(group.groupValues)}`,
                    subtotalDisplay: buildSubtotalDisplay(group.groupValues), // if you want a dedicated column
                    OrderQuantity: group.subtotalQty,
                    LineItemNetValue: Number(group.subtotalValue.toFixed(2)),
                    cssClass: "subtotalRow",
                    disableCheckbox: true
                };

                // Keep values only for selected columns; blank out others
                // This ensures that in subtotal rows, only chosen grouping fields show values in their columns.
                const uniqueKeysInData = Object.keys(baseRows[0] || {});
                uniqueKeysInData.forEach((prop) => {
                    if (aSelectedColumns.includes(prop)) {
                        subtotalRow[prop] = group.groupValues[prop] ?? "";
                    } else if (prop !== "OrderQuantity" && prop !== "LineItemNetValue") {
                        // Preserve numeric totals; clear other fields
                        subtotalRow[prop] = "";
                    }
                });

                // If you specifically want SoldTo/Material shown only when selected:
                if (!aSelectedColumns.includes("SoldTo")) {
                    subtotalRow.SoldTo = "";
                }
                if (!aSelectedColumns.includes("Material")) {
                    subtotalRow.Material = "";
                }

                finalArray.push(subtotalRow);
                finalArray.push(...group.rows);
            });

            // Update the model and rerender
            oCombinedModel.setProperty("/", finalArray);
            sap.ui.getCore().applyChanges();

            const oTable = this.byId("otcTable");

            // ---------- FULL ROW PAINTING (ALL INNER TABLES) ----------
            const BG = "#ffe9a8";       // main subtotal background
            const BG_HOVER = "#ffe9a8"; // optional hover
            const TEXT_WEIGHT = "700";  // bold

            function paintVisibleRow(iVisibleIndex, bSubtotal) {
                const $table = jQuery(oTable.getDomRef());
                const $mainTr = jQuery(oTable.getRows()[iVisibleIndex]?.getDomRef());
                const $fixedTr = $table.find(".sapUiTableFixed tbody tr").eq(iVisibleIndex);
                const $hdrTr = $table.find(".sapUiTableRowHdr tbody tr").eq(iVisibleIndex);

                function setRowStyles($tr, apply) {
                    if (!$tr || !$tr.length) return;

                    const $tds = $tr.find("td");
                    const $texts = $tr.find(".sapMText, .sapMLabel, .sapMObjectIdentifier, .sapMObjectNumber");
                    const $selCell = $tr.find(".sapUiTableRowSelectionCell");

                    // Reset
                    $tds.css({ backgroundColor: "" });
                    $texts.css({ fontWeight: "" });
                    $selCell.css({ opacity: "", pointerEvents: "" });

                    if (apply) {
                        $tds.css({ backgroundColor: BG });
                        $texts.css({ fontWeight: TEXT_WEIGHT });
                        $selCell.css({ opacity: 0.45, pointerEvents: "none" });

                        $tr.off("mouseenter.subtotal mouseleave.subtotal")
                            .on("mouseenter.subtotal", function () {
                                jQuery(this).find("td").css("background-color", BG_HOVER);
                            }).on("mouseleave.subtotal", function () {
                                jQuery(this).find("td").css("background-color", BG);
                            });
                    } else {
                        $tr.off("mouseenter.subtotal mouseleave.subtotal");
                    }
                }

                setRowStyles($mainTr, bSubtotal);
                setRowStyles($fixedTr, bSubtotal);
                setRowStyles($hdrTr, bSubtotal);
            }

            function applyRowStyles() {
                const aRows = oTable.getRows(); // visible rows only
                aRows.forEach((oRow, iVisibleIndex) => {
                    const oCtx = oRow.getBindingContext("combinedModel");
                    const bSubtotal = !!(oCtx && oCtx.getProperty("isSubtotal"));
                    paintVisibleRow(iVisibleIndex, bSubtotal);
                });
            }

            const oBinding = oTable.getBinding("rows");
            if (oBinding) {
                oBinding.detachDataReceived(applyRowStyles);
                oBinding.detachChange(applyRowStyles);
                oBinding.attachDataReceived(applyRowStyles);
                oBinding.attachChange(applyRowStyles);
            }
            oTable.detachEvent("rowsUpdated", applyRowStyles);
            oTable.attachEvent("rowsUpdated", applyRowStyles);
            applyRowStyles();

            // ---------- BLOCK SELECTION FOR SUBTOTAL ROWS ----------
            oTable.setSelectionMode(tableLibrary.SelectionMode.MultiToggle);
            if (!this._selectionGuardAttached) {
                this._selectionGuardAttached = true;
                oTable.attachRowSelectionChange((oEvent) => {
                    if (!oEvent.getParameter("userInteraction")) return;
                    const aIndices = oEvent.getParameter("rowIndices") || [];
                    aIndices.forEach((iIndex) => {
                        const oCtx = oTable.getContextByIndex(iIndex);
                        if (!oCtx) return;
                        const bBlocked = !!oCtx.getProperty("isSubtotal") || !!oCtx.getProperty("disableCheckbox");
                        if (bBlocked) {
                            oTable.removeSelectionInterval(iIndex, iIndex);
                        }
                    });
                });
            }
        },

        _removeExactRowDuplicates: function (aData) {
            const mSeen = new Set();
            const aOut = [];

            (aData || []).forEach((o) => {
                if (!o) { return; }

                // Stable stringify: ensure same order of keys
                const aKeys = Object.keys(o).sort();
                const sKey = aKeys.map(k => `${k}:${String(o[k])}`).join("|");

                if (mSeen.has(sKey)) { return; }
                mSeen.add(sKey);
                aOut.push(o);
            });

            return aOut;
        },

        createTableRow: function (sId, oContext) {
            const isSubtotal = oContext.getProperty("isSubtotal");

            const oItem = new ColumnListItem({
                type: isSubtotal ? "Inactive" : "Active",
                cells: [
                    new Text({ text: isSubtotal ? oContext.getProperty("subtotalText") : oContext.getProperty("SalesOrder") }),
                    new Text({ text: oContext.getProperty("SalesOrderItem") }),
                    new Text({ text: oContext.getProperty("Customer") }),
                    new Text({ text: oContext.getProperty("MaterialGroup") }),
                    new Text({ text: oContext.getProperty("OrderQuantity") }),
                    new Text({ text: oContext.getProperty("LineItemNetValue") })
                ]
            });

            if (isSubtotal) {
                oItem.addStyleClass("subtotalRow"); // Light yellow styling
            }

            return oItem;
        },

        onUpdatePlant: function () {

            let MainModel = this.getOwnerComponent().getModel();
            const oTable = this.getView().byId("otcTable");
            const aSelectedIndices = oTable.getSelectedIndices();
            const aSelectedItems = aSelectedIndices
                .map((iIndex) => oTable.getContextByIndex(iIndex))
                .filter(Boolean);

            const aSelKeys = aSelectedItems
            .map((oContext) => {
                const o = oContext.getObject();
                return this._buildSelKey(o);
            })
            .filter(Boolean);
            
            this._pendingSelectionKeys = aSelKeys;

            // Build payloads from selected rows
            const aPayloads = aSelectedItems.map((oContext) => {
                const o = oContext.getObject(); // row data from combinedModel
                return {
                    SalesOrder: o.SalesOrder,
                    SalesOrderItem: o.SalesOrderItem,
                    ProductionPlant: o.Plant // your input value
                };
            });
            console.log("sele : ", aPayloads);

            // Guard: no selection
            if (aSelectedItems.length === 0) {
                MessageBox.warning("Please select record(s) to update");
                return;
            }

            const oRowData = aSelectedItems[0].getObject(); // context -> object
            console.log("p : ", oRowData.Plant);
            const sPlant = oRowData.Plant;


            // Create dialog if not exists
            if (!this._oPlantDialog) {
                this._oPlantDialog = new Dialog({
                    title: "Update Plant",
                    content: [
                        new VBox({
                            items: [
                                new Text({ text: "Current Plant : " + sPlant }),
                                new Label({ text: "Enter Plant:", labelFor: "plantInput" }),
                                new Input("plantInput", {
                                    placeholder: "e.g., 14DM",
                                    showValueHelp: true,
                                    valueHelpRequest: this.onPlantValueHelp.bind(this)
                                }).addStyleClass("sapUiTinyMargin sapUiTinyPadding")
                            ]
                        }).addStyleClass("sapUiSmallMargin")
                    ],
                    beginButton: new Button({
                        text: "OK",
                        press: async () => {

                            const sPlant = sap.ui.getCore().byId("plantInput").getValue();
                            if (!sPlant) {
                                MessageBox.error("Please enter a plant value");
                                return;
                            }
                            const oModel = this.getOwnerComponent().getModel("API_SALES_ORDER_SRV");
                          //  oModel.setUseBatch(false)
                            // sap.ui.core.BusyIndicator.show(0);

                            const wait = (ms) => new Promise(r => setTimeout(r, ms));

                            const isLockError = (oError) => {
                                const raw = (oError && (oError.message || oError.responseText)) || "";
                                // Typical texts: "currently being processed", "locked", message V1 042
                                return /currently being processed|locked|V1\s*0?42/i.test(raw);
                            };

                            const updateOneItem = (sOrder, sItem) => new Promise((resolve, reject) => {
                                const sPath = `/A_SalesOrderItem(SalesOrder='${sOrder}',SalesOrderItem='${sItem}')`;
                                const oPayload = { ProductionPlant: sPlant };
                                oModel.update(sPath, oPayload, {
                                    // Helps with optimistic concurrency; see SAP ETag docs
                                    headers: { "If-Match": "*" },
                                    refreshAfterChange: false,
                                    success: () => resolve(),
                                    error: (err) => reject(err)
                                });
                            });

                            // Group selected items by SalesOrder to avoid cross-order interleaving
                            const groupByOrder = {};
                            aSelectedItems.forEach(sel => {
                                const r = sel.getObject();
                                (groupByOrder[r.SalesOrder] ||= []).push(r);
                            });

                            let successCount = 0;
                            let failCount = 0;
                            const errorDetails = [];

                            // Process orders one-by-one, and within each order, items sequentially
                            for (const [sOrder, rows] of Object.entries(groupByOrder)) {
                                for (const r of rows) {
                                    // Retry a few times if you hit a transient lock
                                    let ok = false, errSaved;
                                    for (let attempt = 1; attempt <= 3; attempt++) {
                                        try {
                                            await updateOneItem(r.SalesOrder, r.SalesOrderItem);
                                            ok = true;
                                            break;
                                        } catch (err) {
                                            errSaved = err;
                                            if (isLockError(err) && attempt < 3) {
                                                // exponential backoff: 800ms, 1600ms
                                                await wait(800 * attempt);
                                                continue;
                                            }
                                            break;
                                        }
                                    }

                                    if (ok) {
                                        successCount++;
                                    } else {
                                        failCount++;
                                        let backendMsg = "";
                                        try {
                                            const resp = JSON.parse(errSaved.responseText || "{}");
                                            backendMsg = resp.error?.message?.value || errSaved.message || "Unknown error";
                                        } catch (e) {
                                            backendMsg = errSaved.message || "Unknown error";
                                        }
                                        errorDetails.push(
                                            `SalesOrder: ${r.SalesOrder}, Item: ${r.SalesOrderItem}, Error: ${backendMsg}`
                                        );
                                    }
                                }
                            }

                            // Clean up dialog and refresh UI
                            sap.ui.getCore().byId("plantInput").setValue("");
                            this._oPlantDialog.close();
                            this._oPlantDialog.destroy();
                            this._oPlantDialog = null;

                            // Refresh table binding
                            const oTable = this.byId("otcTable");
                            const oBind = oTable.getBinding("rows");
                            if (oBind) { oBind.refresh(true); }
                            // const selectedKeys = sap.ui.getCore().byId("columnSelector").getSelectedKeys();

                            if (failCount > 0) {
                                MessageBox.error(
                                    `Plants updated for ${successCount} records and failed for ${failCount} records.\n\nDetails:\n${errorDetails.join("\n")}`,
                                    {
                                        actions: [MessageBox.Action.OK],
                                        onClose: () => {
                                            this.onGoToReport();
                                            if (sap.ui.getCore().byId("columnSelector")) {
                                                const selectedKeys = sap.ui.getCore().byId("columnSelector").getSelectedKeys();
                                                this.onGenerateSubtotals(selectedKeys)
                                            }
                                        }
                                    }
                                );
                            } else {
                                MessageBox.success(
                                    `Plants updated for all ${successCount} records`,
                                    {
                                        actions: [MessageBox.Action.OK],
                                        onClose: () => {
                                            this.onGoToReport();
                                            if (sap.ui.getCore().byId("columnSelector")) {
                                                const selectedKeys = sap.ui.getCore().byId("columnSelector").getSelectedKeys();
                                                this.onGenerateSubtotals(selectedKeys)
                                            }
                                            // this.onGenerateSubtotals(selectedKeys);
                                        }
                                    }
                                );
                            }
                        }
                    }),
                    endButton: new Button({
                        text: "Cancel",
                        press: () => {
                            this._oPlantDialog.close();
                            this._oPlantDialog.destroy();
                            this._oPlantDialog = null;

                        }
                    })
                });

                // Attach custom data to dialog
                this._oPlantDialog.data("key", "Plant");
                this._oPlantDialog.data("title", "Plant");
                this._oPlantDialog.data("path", "I_Plant");

                this.getView().addDependent(this._oPlantDialog);

            }
            this._oPlantDialog.open();
        },

        // Value Help for Plant (Update Plants dialog) – V4 value-help service I_Plant
        onPlantValueHelp: async function () {
            const key = this._oPlantDialog.data("key");
            const title = this._oPlantDialog.data("title");
            const path = this._oPlantDialog.data("path");
            let oVH;
            try {
                oVH = await this._getValueHelp(key, path);
            } catch (e) {
                Log.error("Plant value help could not be loaded", e);
                MessageBox.error("Plant value help could not be loaded.");
                return;
            }
            if (!this._oPlantValueHelpDialog) {
                this._oPlantValueHelpDialog = new SelectDialog({
                    title: "Select " + title,
                    items: {
                        path: "/" + oVH.collection,
                        template: new StandardListItem({
                            title: "{Plant}",
                            description: "{PlantName}"
                        })
                    },
                    search: function (oEvent) {
                        const sValue = oEvent.getParameter("value");
                        const oFilter = new Filter("Plant", FilterOperator.Contains, sValue);
                        oEvent.getSource().getBinding("items").filter([oFilter]);
                    },
                    confirm: function (oEvent) {
                        const oSelectedItem = oEvent.getParameter("selectedItem");
                        if (oSelectedItem) {
                            sap.ui.getCore().byId("plantInput").setValue(oSelectedItem.getTitle());
                        }
                    }
                });
                this._oPlantValueHelpDialog.setModel(oVH.model);
                this.getView().addDependent(this._oPlantValueHelpDialog);
            }

            this._oPlantValueHelpDialog.open();
        },

        formatDateToDDMMYYYY: function (oDate) {
            if (!oDate) {
                return "";
            }
        
            const s = String(oDate).trim();
        
            // if zero date then blank
            if (s === "00000000") {
                return "";
            }
        
            // if YYYYMMDD
            if (/^\d{8}$/.test(s)) {
                const year = s.substring(0, 4);
                const month = s.substring(4, 6);
                const day = s.substring(6, 8);
        
                if (month === "00" || day === "00") {
                    return "";
                }
        
                return month + "/" + day + "/" + year;
            }
        
            const date = new Date(s);
            if (isNaN(date.getTime())) {
                return "";
            }
        
            const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
            const dd = String(date.getUTCDate()).padStart(2, "0");
            const yyyy = date.getUTCFullYear();
        
            return mm + "/" + dd + "/" + yyyy;
        },


        _ensureToken: function (oMultiInput, sVal) {
            const v = (sVal || "").trim();
            if (!v) { return; }
            const exists = (oMultiInput.getTokens() || []).some((t) =>
                t.getKey() === v || t.getText() === v
            );
            if (!exists) {
                oMultiInput.addToken(new Token({ key: v, text: v }));
            }
        },

        _getTokenValues: function (oMultiInput) {
            return (oMultiInput.getTokens() || []).map((t) => t.getKey() || t.getText());
        },

        _removeAllTokens: function (oMultiInput) {
            (oMultiInput.getTokens() || []).forEach((t) => oMultiInput.removeToken(t));
            oMultiInput.setValue("");
        },

        // Create tokens from typed/pasted text (comma, semicolon, whitespace, newline)
        onMultiInputChange: function (oEvent) {
            const oMI = oEvent.getSource();
            const sVal = (oMI.getValue() || "").trim();
            if (!sVal) { return; }
            const aParts = sVal.split(/[,\n;\s]+/).map(s => s.trim()).filter(Boolean);
            aParts.forEach((v) => this._ensureToken(oMI, v));
            oMI.setValue(""); // flush buffer into tokens
        },

        onTokenUpdate: function (/*oEvent*/) {
            // Optional: react to token add/remove if needed
        },

        onValueHelpRequest: async function (oEvent) {
            const oInput = oEvent.getSource(); // sap.m.MultiInput
            const sProp = oInput.data("property");
            const title = oInput.data("title") || sProp;

            if (!this._busyDialog) {
                this._busyDialog = new BusyDialog({ title: "Loading", text: "Please wait..." });
            }
            this._busyDialog.open();

            let oVH;
            try {
                oVH = await this._getFilterValueHelp(sProp);
            } catch (e) {
                this._busyDialog.close();
                Log.error("Value help could not be loaded for " + sProp, e);
                MessageBox.error("Value help for " + title + " could not be loaded.");
                return;
            }
            const key = oVH.key;
            const keyDesc = oVH.desc;
            const oModel = oVH.model;
            const that = this;

            const oValueHelpDialog = new ValueHelpDialog({
                title: title,
                supportMultiselect: true,
                supportRanges: false, // discrete tokens only
                key: key,
                descriptionKey: keyDesc || key,
                filterMode: true,
                ok: function (oEvt) {
                    const aTokens = oEvt.getParameter("tokens") || [];
                    const existingTokens = (oInput.getTokens && oInput.getTokens()) || [];
                    aTokens.forEach(function (t) {
                        const sKey = (t.getKey && t.getKey()) || (t.getText && t.getText()) || "";
                        const sText = (t.getText && t.getText()) || sKey;
                        const exists = existingTokens.some(function (et) {
                            return (et.getKey && et.getKey() === sKey) || (et.getText && et.getText() === sText);
                        });
                        if (!exists && oInput.isA("sap.m.MultiInput")) {
                            oInput.addToken(new Token({ key: sKey, text: sText }));
                        }
                    });
                    oValueHelpDialog.close();
                },
                cancel: function () { oValueHelpDialog.close(); },
                afterClose: function () { oValueHelpDialog.destroy(); }
            });

            oValueHelpDialog.setModel(oModel);

            // --- search inputs: Key & Description ---
            const oKeySearch = new Input({ placeholder: "Search " + title });
            const oDescSearch = new Input({ placeholder: "Search Description" });

            let iDebounce = null;
            const triggerSearch = function () {
                if (iDebounce) {
                    clearTimeout(iDebounce);
                }
                iDebounce = setTimeout(function () {
                    const sKeyQuery = (oKeySearch.getValue() || "").trim();
                    const sDescQuery = (oDescSearch.getValue() || "").trim();
                    const oTable = oValueHelpDialog.getTable();
                    const oBinding = oTable.getBinding(oTable.isA("sap.ui.table.Table") ? "rows" : "items");
                    const aFilters = [];
                    if (sKeyQuery) {
                        aFilters.push(new Filter(key, FilterOperator.Contains, sKeyQuery));
                    }
                    if (keyDesc && sDescQuery) {
                        aFilters.push(new Filter(keyDesc, FilterOperator.Contains, sDescQuery));
                    }
                    if (oBinding) {
                        oBinding.filter(aFilters); // AND (all must match)
                    }
                    oValueHelpDialog.update();
                }, 200);
            };

            const oFilterBar = new CompFilterBar({ advancedMode: false, search: triggerSearch });
            oFilterBar.addFilterGroupItem(new FilterGroupItem({
                groupName: "default", name: key, label: title, control: oKeySearch, visibleInFilterBar: true
            }));
            if (keyDesc) {
                oFilterBar.addFilterGroupItem(new FilterGroupItem({
                    groupName: "default", name: keyDesc, label: "Description", control: oDescSearch, visibleInFilterBar: true
                }));
            }
            oKeySearch.attachLiveChange(triggerSearch);
            oDescSearch.attachLiveChange(triggerSearch);
            oFilterBar.setVisible(true);
            oValueHelpDialog.setFilterBar(oFilterBar);

            oValueHelpDialog.getTableAsync().then(function (oTable) {
                oTable.setModel(oModel);
                oTable.removeAllColumns();

                const oNonEmptyFilter = new Filter({ path: key, operator: FilterOperator.NE, value1: "" });
                const mParameters = that._valueHelpParameters(oVH);

                if (oTable.isA("sap.ui.table.Table")) {
                    oTable.addColumn(new UiColumn({
                        label: new Label({ text: title }),
                        template: new Text({ text: "{" + key + "}" }),
                        sortProperty: key,
                        filterProperty: key
                    }));
                    if (keyDesc) {
                        oTable.addColumn(new UiColumn({
                            label: new Label({ text: "Description" }),
                            template: new Text({ text: "{" + keyDesc + "}" }),
                            sortProperty: keyDesc,
                            filterProperty: keyDesc
                        }));
                    }
                    oTable.bindRows({ path: "/" + oVH.collection, filters: [oNonEmptyFilter], parameters: mParameters });
                } else if (oTable.isA("sap.m.Table")) {
                    oTable.addColumn(new MColumn({ header: new Label({ text: title }) }));
                    const aCells = [new Text({ text: "{" + key + "}" })];
                    if (keyDesc) {
                        oTable.addColumn(new MColumn({ header: new Label({ text: "Description" }) }));
                        aCells.push(new Text({ text: "{" + keyDesc + "}" }));
                    }
                    oTable.bindItems({
                        path: "/" + oVH.collection,
                        filters: [oNonEmptyFilter],
                        template: new ColumnListItem({ cells: aCells }),
                        parameters: mParameters
                    });
                }

                if (oInput.isA("sap.m.MultiInput")) {
                    oValueHelpDialog.setTokens(oInput.getTokens());
                }
                if (oValueHelpDialog.setKey) {
                    oValueHelpDialog.setKey(key);
                }
                if (oValueHelpDialog.setDescriptionKey) {
                    oValueHelpDialog.setDescriptionKey(keyDesc || key);
                }
                oValueHelpDialog.update();
                that._busyDialog.close();
                oValueHelpDialog.open();
            }).catch(function (e) {
                that._busyDialog.close();
                Log.error("Value help dialog failed", e);
            });
        },


        _collectValues: function (id) {
            const oCtrl = this.byId(id);
            if (!oCtrl) {
                // Helps debugging missing IDs
                console.warn("Control not found for id:", id);
                return [];
            }

            // MultiInput: tokens + buffer text split
            if (oCtrl instanceof MultiInput && typeof oCtrl.getTokens === "function") {
                const aTokens = (oCtrl.getTokens() || []).map(t => t.getKey() || t.getText()).filter(Boolean);
                const sBuf = (oCtrl.getValue() || "").trim();
                const aBufParts = sBuf ? sBuf.split(/[,\n;\s]+/).map(s => s.trim()).filter(Boolean) : [];
                return Array.from(new Set([...aTokens, ...aBufParts]));
            }

            // MultiComboBox: selected items
            if (oCtrl instanceof MultiComboBox) {
                const aItems = oCtrl.getSelectedItems() || [];
                const aVals = aItems.map(it => (typeof it.getKey === "function" && it.getKey()) || it.getText()).filter(Boolean);
                return Array.from(new Set(aVals));
            }

            // Any control with getValue(): split pasted input to support multiple values
            if (typeof oCtrl.getValue === "function") {
                const sVal = (oCtrl.getValue() || "").trim();
                const aVals = sVal ? sVal.split(/[,\n;\s]+/).map(s => s.trim()).filter(Boolean) : [];
                return Array.from(new Set(aVals));
            }

            // Fallback
            return [];
        },

        onGoToReport: async function () {
            // Filter fields generated from UI.SelectionFields: OR within a field, AND across fields
            const aFiltersAND = [];
            (this._aFilterDefs || []).forEach(function (def) {
                if (def.isDate) {
                    const oDRS = this.byId(def.id);
                    if (!oDRS) { return; }
                    const dFrom = oDRS.getDateValue();
                    const dTo = oDRS.getSecondDateValue() || dFrom; // single day if only one date is picked
                    if (dFrom && dTo) {
                        // Edm.Date -> "YYYY-MM-DD"
                        aFiltersAND.push(new Filter(def.property, FilterOperator.BT,
                            this._fmtDateYYYYMMDD(dFrom), this._fmtDateYYYYMMDD(dTo)));
                    }
                    return;
                }
                const aVals = this._collectValues(def.id);
                if (aVals.length > 0) {
                    const aOr = aVals.map(function (v) { return new Filter(def.property, FilterOperator.EQ, v); });
                    aFiltersAND.push(new Filter({ filters: aOr, and: false }));
                }
            }.bind(this));

            // Busy dialog
            if (!this._busyDialog) {
                this._busyDialog = new BusyDialog({ title: "Loading", text: "Please wait..." });
            }
            this._busyDialog.open();

            try {
                const oModel = this._getMainModel();
                const mProps = await this._getReportProperties();

                // autoExpandSelect is on for the main model -> request every property explicitly
                const aData = await this._readAll(oModel, REPORT_PATH,
                    aFiltersAND.length ? [new Filter({ filters: aFiltersAND, and: true })] : [],
                    { $select: Object.keys(mProps).join(",") });

                const aUniqueData = this._removeExactRowDuplicates(aData);

                // Convert numeric fields to Number so UI sort / subtotals work numerically (not as text).
                // V4 delivers Edm.Decimal as string.
                const aNumericProps = Object.keys(mProps).filter(function (p) {
                    return NUMERIC_EDM_TYPES.indexOf(mProps[p]) !== -1;
                });
                (aUniqueData || []).forEach(function (item) {
                    if (!item) { return; }
                    aNumericProps.forEach(function (p) {
                        const v = item[p];
                        if (v !== null && v !== undefined && v !== "") {
                            const n = Number(v);
                            item[p] = Number.isFinite(n) ? n : null;
                        } else {
                            item[p] = null;
                        }
                    });
                });

                // Totals only when filters applied
                if (aFiltersAND.length > 0) {
                    let qtySum = 0;
                    let netSum = 0;

                    (aUniqueData || []).forEach(function (item) {
                        const q = Number(item && item.OrderQuantity);
                        const n = Number(item && item.LineItemNetValue);
                        if (!Number.isNaN(q)) { qtySum += q; }
                        if (!Number.isNaN(n)) { netSum += n; }
                    });

                    this.byId("totalBox").setVisible(true);
                    this.byId("sumQty").setText("Total Order Quantity: " + qtySum);
                    this.byId("sumNet").setText("Total Net Line Value: " + (Number.isFinite(netSum) ? netSum.toFixed(2) : "0.00"));
                } else {
                    this.byId("totalBox").setVisible(false);
                }

                // Bind results
                this.byId("otcTable").setVisible(true);
                this.byId("buttons").setVisible(true);
                const oJSON = new JSONModel(aUniqueData);
                oJSON.setSizeLimit(Math.max(100, aUniqueData.length));
                this.getView().setModel(oJSON, "combinedModel");

                if (sap.ui.getCore().byId("columnSelector")) {
                    const selectedKeys = sap.ui.getCore().byId("columnSelector").getSelectedKeys();
                    this.onGenerateSubtotals(selectedKeys);
                }

                if (this._pendingSelectionKeys && this._pendingSelectionKeys.length > 0) {
                    const oTable = this.byId("otcTable");
                    const oBind = oTable && oTable.getBinding("rows");
                    if (oBind) {
                        oBind.attachEventOnce("change", function () {
                            this._restoreSelection(this._pendingSelectionKeys);
                            this._pendingSelectionKeys = null;
                        }.bind(this));
                    }
                }

            } catch (err) {
                Log.error("Error fetching data", err);
                MessageBox.error("Unable to fetch data. Please try again.");
            } finally {
                this._busyDialog.close();
            }
        },

        _fmtDateYYYYMMDD: function (d) {
            if(!d) { return "" };
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, "0");
            const dd = String(d.getDate()).padStart(2, "0");
            return `${yyyy}-${mm}-${dd}`;
        }
    });
});
