/* English labels added by the UI redesign (UI_REDESIGN_PLAN.md).
   Kept apart from en.ts and merged in by locales/index.ts → loadLocale;
   keys already defined in en.ts always win. */
const redesignEN = {
  "translation": {
    "admin": {
      "app_modules": {
        "key": "Key",
        "label": "Label",
        "no_add_note": "Modules cannot be added or deleted here. Each one is backed by screens and a route that ship inside the app, so a module invented here would appear in every dropdown and lead nowhere. Deactivate one instead to stop new people being granted it.",
        "opens": "Opens",
        "screens": "Screens",
        "subtitle": "One row per app in the mobile build. Grant a module under Mobile App Access in Staff (or Customer) Access Configuration; what people can do inside it comes from the ordinary screen permissions.",
        "surface": "Surface",
        "title": "App Modules",
        "toggle_active": "Click to activate / deactivate"
      },
      "bin": {
        "group_organisation": "Organisation",
        "stat_with_qr": "With QR code"
      },
      "bin_collection_event": {
        "section_gps": "Location & notes",
        "section_gps_desc": "Where the driver was when the bin was recorded.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this event belongs to.",
        "section_outcome": "Collection outcome",
        "section_outcome_desc": "Status, weight and photo evidence for this bin.",
        "section_trip": "Trip & bin",
        "section_trip_desc": "Pick the date and trip, then the collection point; the bin follows the stop."
      },
      "bin_form": {
        "section_coordinates": "Coordinates",
        "section_coordinates_desc": "Defaults to the collection point's location; adjust if the bin sits elsewhere",
        "section_details": "Bin details",
        "section_details_desc": "Capacity, type, waste type, name and status",
        "section_location": "Location",
        "section_location_desc": "District and city down to ward and collection point",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this bin belongs to"
      },
      "city_form": {
        "drawer_desc": "Fill in the steps below; required fields are marked *.",
        "section_details": "City details",
        "section_details_desc": "Name and status",
        "section_location_desc": "Continent down to the district this city is in",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this city belongs to"
      },
      "collection_point": {
        "drawer_desc": "Location, coordinates and bins for this collection point; required fields are marked *."
      },
      "company_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Company details",
        "section_details_desc": "Name and status",
        "section_logo_desc": "Shown in the app header for this company"
      },
      "complaint": {
        "category": {
          "add_category": "Add Category",
          "add_subcategory": "Add Subcategory",
          "categories": "Categories",
          "empty": "No categories found",
          "empty_subcategories": "No subcategories found for this category",
          "select_hint": "Select a category above to manage its subcategories.",
          "subcategory_count": "Subcategories",
          "title": "Categories & Subcategories"
        },
        "feedback": {
          "avg_rating": "Average rating",
          "empty": "No feedback found",
          "not_solved": "Not solved",
          "search": "Search Feedback...",
          "solved": "Issue solved",
          "subtitle": "Citizen feedback captured after resolution",
          "title": "Complaint Feedback"
        },
        "form": {
          "drawer_desc": "Complaint ticketing setup",
          "section_details": "Details",
          "section_details_desc": "Code, name and defaults.",
          "section_escalation_desc": "Resolve-within time for each level of the project's staff hierarchy.",
          "section_organisation": "Organisation",
          "section_organisation_desc": "Company and project this record belongs to.",
          "section_settings": "Settings",
          "section_settings_desc": "Status and behaviour flags.",
          "section_sla_details_desc": "Which complaints this rule applies to."
        },
        "master": {
          "any": "Any",
          "col_allow_reopen": "Allow Reopen",
          "col_default_department": "Default Department",
          "col_default_priority": "Default Priority",
          "col_module": "Module",
          "col_working_hours": "Working Hours",
          "requires_location": "Requires location",
          "requires_media": "Requires media",
          "source": "Source",
          "subtitle": "Complaint ticketing setup"
        },
        "ticket": {
          "add": "Add Ticket",
          "address": "Address",
          "assigned_staff": "Assigned Staff",
          "col_assignment": "Assignment",
          "col_ticket": "Ticket",
          "empty": "No tickets found",
          "escalated": "Escalated",
          "escalated_to": "Escalated To",
          "escalation_level": "Escalation Level",
          "next_escalation": "Next Escalation",
          "operational_context": "Operational context",
          "overdue": "Overdue",
          "priority": "Priority",
          "search": "Search tickets",
          "subtitle": "Track submitted complaints and operational actions",
          "tickets": "Tickets",
          "title_label": "Title",
          "unassigned": "Unassigned",
          "waste_type": "Waste Type"
        }
      },
      "complaint_audit": {
        "assigned_to": "Assigned to",
        "closed_at": "Closed at",
        "completed_at": "Completed at",
        "feedback_rating": "Feedback rating",
        "first_resolved_after": "First resolved after",
        "group_complaint": "Complaint",
        "group_history": "Reopens & escalations",
        "group_resolution": "Resolution",
        "last_reopen_reason": "Last reopen reason",
        "priority": "Priority",
        "reporter": "Reporter",
        "source": "Source"
      },
      "continent_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Continent details",
        "section_details_desc": "Name and status"
      },
      "country_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Country details",
        "section_details_desc": "Continent, name, dialling code, currency and status"
      },
      "customer_access_config": {
        "app_screens": "App screens",
        "configured": "Configured",
        "customers": "Customers",
        "no_app_access": "No app access",
        "screens_desc": "App screens shown once they are signed in.",
        "subtitle": "Which app a customer may sign into, and which screens they see once inside."
      },
      "customer_creation": {
        "group_address": "Address",
        "group_contact": "Contact & login",
        "group_organisation": "Organisation",
        "group_property": "Property & waste"
      },
      "daily_trip_assignment": {
        "approval_status": "Approval status",
        "auto_generate_at": "Auto generate at",
        "auto_generate_hint": "This is the cron-like generation time. Trip start time is managed separately on the Trip Plan or Daily Trip record.",
        "auto_generate_title": "Auto Generate Daily Trips",
        "breakdown": "Breakdown",
        "breakdown_pending": "Breakdown pending",
        "collection_type": "Collection type",
        "crew_vehicle": "Crew / Vehicle",
        "delays": "Delays",
        "driver": "Driver",
        "empty": "No trip assignments found. Select a company and project to load data.",
        "enabled": "Enabled",
        "group_crew": "Crew & vehicle",
        "group_events": "Events",
        "group_timing": "Timing",
        "group_trip": "Trip",
        "list_subtitle": "Manage daily trip plans with assigned collection points",
        "list_title": "Daily Trip Plans",
        "needs_attention": "Needs attention",
        "new_plan": "New Daily Trip Plan",
        "no_collection_today": "No collection today",
        "operator": "Operator",
        "retrip": "Re-Trip",
        "retrip_pending": "Re-Trip pending",
        "run_scheduler": "Run Scheduler",
        "running": "Running...",
        "search_placeholder": "Search assignments...",
        "section_coverage": "Coverage & waste types",
        "section_coverage_desc": "Area served by this trip and the waste streams it collects.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this trip belongs to.",
        "section_schedule": "Schedule & crew",
        "section_schedule_desc": "When the trip runs, which plan it follows and who works it.",
        "section_status": "Status & remarks",
        "section_status_desc": "Progress of the trip and any notes for the crew.",
        "service_notice": "Service notice",
        "stop_progress": "Stop progress",
        "trips": "Trips",
        "vehicle": "Vehicle"
      },
      "daily_trip_collection_point": {
        "collection_group": "Collection",
        "section_collection": "Collection status",
        "section_collection_desc": "Whether the bin was collected, when, by whom and how much.",
        "section_exception": "Skip / miss details",
        "section_exception_desc": "Why the stop was skipped or missed, and where it was reported.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this stop belongs to.",
        "section_stop": "Trip & stop",
        "section_stop_desc": "The trip, the collection point and the bin to collect.",
        "stat_exceptions": "Skipped / Missed",
        "stat_open": "Pending / In Progress"
      },
      "daily_trip_log": {
        "breakdown": "Breakdown",
        "col": {
          "route_plan": "Route / plan"
        },
        "extra_operators": "Extra operators",
        "kpi": {
          "unverified_count": "{{count}} awaiting verification"
        },
        "progress": {
          "pending": "Pending",
          "skipped": "Skipped",
          "visited": "Visited"
        },
        "report_stat_of_total": "of {{total}} collected"
      },
      "department_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Department details",
        "section_details_desc": "Name, code, status and description"
      },
      "designation_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Designation details",
        "section_details_desc": "Name, department, status and description"
      },
      "district_form": {
        "drawer_desc": "Fill in the steps below; required fields are marked *.",
        "section_details": "District details",
        "section_details_desc": "Name and status",
        "section_location_desc": "Continent, country and state this district is in",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this district belongs to"
      },
      "district_leader_form": {
        "section_login": "Leader & login",
        "section_login_desc": "Name, contact, login credentials and status",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company, project and the district this leader covers"
      },
      "fuel": {
        "drawer_desc": "Fuel types used by vehicles.",
        "section_details": "Fuel details",
        "section_details_desc": "Fuel type name, description and status."
      },
      "household_pickup_event": {
        "created_at": "Recorded at",
        "section_collection": "Collection crew",
        "section_collection_desc": "Collector and vehicle",
        "section_household": "Household",
        "section_household_desc": "Customer, zone and property",
        "section_pickup": "Pickup",
        "section_pickup_desc": "When, how much and the waste source"
      },
      "login_audit": {
        "last_activity": "Last activity",
        "logout_at": "Logged out at",
        "reason": "Reason",
        "stat_active": "Active sessions",
        "stat_failed": "Failed logins",
        "stat_timed_out": "Timed out / expired",
        "stat_total": "Logins",
        "user_agent": "User agent"
      },
      "main_screen_form": {
        "drawer_desc": "Main screens are the second level of the navigation menu.",
        "section_details": "Main screen details",
        "section_details_desc": "Which menu group it sits under and how it is labelled."
      },
      "main_screen_type_form": {
        "drawer_desc": "Main screen types group main screens in the navigation menu.",
        "section_details": "Type details",
        "section_details_desc": "The top-level menu group and whether it is in use."
      },
      "panchayat_form": {
        "drawer_desc": "Fill in the steps below; required fields are marked *.",
        "section_details": "PLB details",
        "section_details_desc": "Name, agreed weight and status",
        "section_geo": "Geolocation",
        "section_geo_desc": "Centre point and geofence shape",
        "section_location_desc": "State, district and city this PLB is in",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this PLB belongs to"
      },
      "panchayat_leader_form": {
        "section_login": "Leader & login",
        "section_login_desc": "Name, contact, login credentials and status",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company, project and the PLB this leader covers"
      },
      "panchayat_list": {
        "agreed_weight": "Agreed Weight",
        "agreement": "Agreement"
      },
      "plant_form": {
        "drawer_desc": "Fill in the steps below; required fields are marked *.",
        "section_details": "Plant details",
        "section_details_desc": "Name and status",
        "section_location_desc": "Where the plant is; use auto-detect when on site",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this plant serves"
      },
      "plant_list": {
        "coordinates": "Coordinates"
      },
      "project_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_admin": "Company admin login",
        "section_details": "Project details",
        "section_details_desc": "Company, name, status and description",
        "section_gps": "GPS integration",
        "section_gps_desc": "Vehicle tracking API endpoints and Vamosys authentication parameters",
        "section_integrations": "Weighment & attendance",
        "section_integrations_desc": "Weighbridge and attendance sync endpoints",
        "section_logo_desc": "Printed on customer QR stickers"
      },
      "project_staff_hierarchy": {
        "drawer_desc": "Required fields are marked *.",
        "field_required": "This field is required",
        "section_chain": "Reporting chain",
        "section_chain_desc": "Project, role, who it reports to and its level",
        "section_settings": "Escalation & status",
        "section_settings_desc": "Whether this level takes part in complaint escalation"
      },
      "property_form": {
        "section_details": "Property details",
        "section_details_desc": "Name and status",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this property belongs to"
      },
      "reports": {
        "trip_summary": {
          "filters": {
            "date_range": "Date range"
          },
          "subtitle": "Trips, odometer readings and movement counts for one vehicle over a time range"
        },
        "waste_summary": {
          "stat_all_clear": "All clear",
          "stat_month_total": "Month total",
          "stat_review": "Review needed"
        }
      },
      "spare_category": {
        "drawer_desc": "Spare-part categories and their units.",
        "section_details": "Category details",
        "section_details_desc": "Category name, unit of measure and status.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this category belongs to.",
        "stat_categories": "Categories",
        "stat_units": "Units used"
      },
      "spare_issue": {
        "drawer_desc": "Issue spares to a vehicle or record a return to stock.",
        "exceeds_stock": "Quantity is more than the available stock.",
        "remarks": "Remarks",
        "section_notes": "Notes & status",
        "section_notes_desc": "Optional remarks and record status.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project for this transaction.",
        "section_transaction": "Transaction",
        "section_transaction_desc": "Vehicle, item, date, type and quantity issued or returned.",
        "stat_issued_qty": "Issued qty",
        "stat_returned_qty": "Returned qty",
        "stat_transactions": "Transactions",
        "type_issue": "Issue",
        "type_return": "Return",
        "vehicle": "Vehicle"
      },
      "spare_item": {
        "category": "Category",
        "drawer_desc": "Spare-part items, codes and reorder levels.",
        "section_details": "Item details",
        "section_details_desc": "Name, code, reorder level and status.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company, project and the category this item belongs to.",
        "stat_categories": "Categories",
        "stat_items": "Items"
      },
      "spare_stock": {
        "drawer_desc": "Record a spare-parts purchase; it adds to current stock.",
        "movement": "Stock movement",
        "remarks": "Remarks",
        "section_document": "Document & notes",
        "section_document_desc": "Purchase document, remarks and record status.",
        "section_item": "Item",
        "section_item_desc": "Category and item received; code and unit fill in automatically.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project receiving the stock.",
        "section_receipt": "Receipt",
        "section_receipt_desc": "Date, quantity, price and supplier of this purchase.",
        "stat_categories": "Categories",
        "stat_purchase_value": "Purchase value",
        "stat_purchases": "Purchases",
        "stat_received_qty": "Received qty",
        "view_document": "View document"
      },
      "staff_access_configuration": {
        "app_module": "Mobile app",
        "scope": "Access scope",
        "section_basic_desc": "Company, project and the employee this access is for",
        "section_login_desc": "Sign-in credentials and role",
        "stat_mobile_access": "Mobile app access",
        "username": "Username"
      },
      "staff_creation": {
        "department": "Department",
        "placement": "Placement",
        "section_address": "Address",
        "section_address_desc": "Present and permanent address",
        "section_contact_desc": "How to reach this staff member",
        "section_official_desc": "Organisation, role, sign-in and employment details",
        "section_personal_desc": "Personal details"
      },
      "staff_template": {
        "crew_group": "Crew",
        "section_crew": "Crew",
        "section_crew_desc": "The driver, operator and any extra operators on this template.",
        "section_scope": "Company & project",
        "section_scope_desc": "Which company and project this crew template belongs to.",
        "stat_with_extra": "With extra operators"
      },
      "staff_user_type": {
        "contractor_roles": "Contractor roles"
      },
      "staff_user_type_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "Role details",
        "section_details_desc": "User type, staff role and status"
      },
      "state_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "State details",
        "section_details_desc": "Continent, country, name, label and status"
      },
      "sub_property_form": {
        "section_details": "Sub-property details",
        "section_details_desc": "Parent property, name and status",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this sub-property belongs to"
      },
      "trip_delay_report": {
        "acknowledge": "Acknowledge",
        "acknowledged_at": "Acknowledged at",
        "acknowledged_by": "Acknowledged by",
        "coordinates": "Coordinates",
        "delay": "Delay",
        "delay_reason": "Delay Reason",
        "delay_time": "Delay time",
        "empty": "No delays reported.",
        "est_delay": "Est. delay",
        "estimated_delay": "Estimated Delay (minutes) — optional",
        "evidence": "Evidence",
        "evidence_image": "Evidence image",
        "form_desc": "Log a hold-up on a running trip. The vehicle stays on the trip — use Vehicle Breakdown if it needs replacing.",
        "form_title": "Report Trip Delay",
        "group_delay": "Delay",
        "group_review": "Review",
        "latitude": "Latitude",
        "location": "Location",
        "location_optional": "Location (optional)",
        "longitude": "Longitude",
        "mark_resolved": "Mark resolved",
        "reason": "Reason",
        "remarks": "Remarks",
        "report_delay": "Report Delay",
        "reported_at": "Reported at",
        "reported_by": "Reported by",
        "resolved_at": "Resolved at",
        "search": "Search delays…",
        "section_delay": "Delay Details",
        "section_delay_desc": "What held the trip up, where, and the photo evidence.",
        "section_scope": "Scope",
        "section_scope_desc": "Company and project the trip belongs to.",
        "section_trip": "Trip",
        "section_trip_desc": "Pick one of today's open trips; vehicle and crew fill in.",
        "stat_total": "Delays",
        "subtitle": "Hold-ups reported by drivers that did not take the vehicle off the road",
        "supervisor_remarks": "Supervisor remarks",
        "title": "Trip Delays",
        "trip": "Trip",
        "trip_assignment": "Trip Assignment"
      },
      "trip_retrip_request": {
        "approve": "Re-Trip (Approve)",
        "area": "Area",
        "decision_window": "Decision window",
        "describe_reason": "Describe the reason",
        "details_optional": "Details (optional)",
        "driver_auto": "Driver (auto-filled)",
        "empty": "No Re-Trip requests found.",
        "expires_at": "Expires at",
        "form_desc": "Ask to end a running trip with stops still remaining. The trip stays In Progress until a supervisor approves or rejects it.",
        "group_request": "Request",
        "group_review": "Review",
        "group_trip": "Trip",
        "location_vehicle": "Location & Vehicle",
        "new_trip": "Replacement trip",
        "operator_auto": "Operator (auto-filled)",
        "panchayat": "Panchayat",
        "pending_split": "Pending bins / households",
        "pending_stops": "Pending stops",
        "pending_stops_hint": "The supervisor picks which of these carry over when approving.",
        "raise": "Raise Re-Trip Request",
        "raise_request": "Raise Request",
        "reason": "Reason",
        "reason_code": "Reason code",
        "reject": "Reject",
        "request": "Request",
        "requested_at": "Requested at",
        "requested_by": "Requested by",
        "review_remarks": "Review remarks",
        "reviewed_at": "Reviewed at",
        "reviewed_by": "Reviewed by",
        "scheduled_time": "Scheduled time",
        "search": "Search Re-Trip requests…",
        "section_reason": "Reason",
        "section_reason_desc": "Why the remaining stops can't be finished on this trip.",
        "section_scope": "Scope",
        "section_scope_desc": "Company and project of the running trip.",
        "section_trip": "Trip",
        "section_trip_desc": "Pick today's open trip; vehicle, crew and pending stops fill in automatically.",
        "stat_total": "Requests",
        "stat_urgent": "Expiring within 10 min",
        "subtitle": "Drivers asking to end a trip early with stops still remaining",
        "title": "Re-Trip Requests",
        "trip": "Trip",
        "trip_assignment": "Trip Assignment",
        "trip_date": "Trip date",
        "trip_status": "Trip status",
        "type": "Type",
        "vehicle": "Vehicle",
        "vehicle_auto": "Vehicle (auto-filled)",
        "ward": "Ward",
        "zone": "Zone"
      },
      "trip_weighment": {
        "allocated": "Allocated",
        "back_to_list": "Back to List",
        "earlier": "Earlier weighment",
        "edit_subtitle": "Saving re-splits the weight over the bins with the new values.",
        "edit_title": "Edit Weighment",
        "empty": "No weighments entered.",
        "entry_subtitle": "Enter the weighbridge reading for a trip. The weight is split equally over the secondary bins it covers.",
        "entry_title": "Weighbridge Weighment Entry",
        "gross": "Gross",
        "latest": "Latest on trip",
        "less_bins_already_weighed": "Less bins already weighed",
        "less_previous": "Less previous",
        "net": "Net",
        "net_weight": "Net Weight",
        "new": "New Weighment",
        "not_subtracted": "not subtracted",
        "per_bin": "Per bin",
        "position": "Position",
        "remarks": "Remarks",
        "search_placeholder": "Search trip, ticket, weighbridge…",
        "section_bins": "Secondary Bins in this Weighment",
        "section_bins_desc": "Tick the collected bins this reading covers; the weight is split equally over them.",
        "section_bins_saved_desc": "How the saved weight was split over the bins.",
        "section_reading": "Weighbridge Reading",
        "section_reading_desc": "Slip photo, where it was weighed, and the gross/tare or net weight.",
        "section_trip": "Trip",
        "section_trip_desc": "The project, date and trip that was weighed.",
        "slip": "Slip",
        "split_over_bins": "Split over Bins",
        "stat_bins": "Bins weighed",
        "stat_net": "Net weight",
        "stat_plant": "Plant weighments",
        "stat_total": "Total weighments",
        "subtitle": "Weighbridge readings split equally over each trip's secondary bins",
        "tare": "Tare",
        "ticket_no": "Ticket No.",
        "title": "Weighbridge Weighments",
        "trip": "Trip",
        "type": "Type",
        "waste_type": "Waste Type",
        "weighbridge": "Weighbridge",
        "weighbridge_name": "Weighbridge Name",
        "weighed_at": "Weighed At",
        "weights": "Weights"
      },
      "tyre_battery": {
        "drawer_desc": "Repairs, tyres, batteries and general services for a vehicle.",
        "remarks": "Remarks",
        "section_document": "Document & notes",
        "section_document_desc": "Bill or job card, remarks and record status.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project for this service record.",
        "section_service": "Service",
        "section_service_desc": "Vehicle, service type, item, date and cost.",
        "stat_cost": "Service cost",
        "stat_repairs": "Repairs & general",
        "stat_services": "Service records",
        "stat_tyre_battery": "Tyre & battery",
        "view_document": "View document"
      },
      "user_screen_action": {
        "drawer_desc": "Actions (add, edit, view …) are granted per screen in screen permissions.",
        "section_details": "Action details",
        "section_details_desc": "The action's display name and the variable the app checks for it."
      },
      "user_screen_form": {
        "drawer_desc": "User screens are the pages listed under a main screen.",
        "section_details": "Screen details",
        "section_details_desc": "Its name, the folder the page lives in, and whether it is in use.",
        "section_placement": "Placement",
        "section_placement_desc": "The main screen this screen appears under in the menu."
      },
      "user_screen_permission": {
        "drawer_desc": "Pick the scope, then tick the screens and actions to grant.",
        "permission_type": "Permission Type",
        "section_scope": "Scope",
        "section_scope_desc": "The company, project (or company-wide) and kind of permission being granted.",
        "section_screens": "Screens & actions",
        "section_screens_desc": "Add a main screen, then tick the screens and actions it grants."
      },
      "user_type_form": {
        "drawer_desc": "Required fields are marked *.",
        "section_details": "User type details",
        "section_details_desc": "Name and status"
      },
      "vehicle_breakdown": {
        "form": {
          "scope_desc": "Company and project the breakdown is reported under.",
          "section_details_desc": "What happened, when, and where the vehicle stopped.",
          "section_trip": "Trip & crew",
          "section_trip_desc": "Pick today's trip; its vehicle and crew fill in automatically."
        },
        "stats": {
          "awaiting_approval": "Awaiting approval"
        }
      },
      "vehicle_creation": {
        "drawer_desc": "Vehicle details, assignment and compliance documents."
      },
      "vehicle_repair": {
        "drawer_desc": "Repair jobs carried out on a vehicle.",
        "section_notes": "Notes & status",
        "section_notes_desc": "Optional remarks and record status.",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company, project and the vehicle repaired.",
        "section_repair": "Repair",
        "section_repair_desc": "Date, type, problem, workshop and cost."
      },
      "vehicle_type": {
        "drawer_desc": "Vehicle categories used when registering vehicles.",
        "section_details": "Vehicle type details",
        "section_details_desc": "Name, status and an optional description."
      },
      "waste_collected_data": {
        "collection_status": "Collection",
        "drawer_desc": "Record waste collected from a household; required fields are marked *.",
        "section_customer": "Customer",
        "section_customer_desc": "Household served; address details fill in from the customer record",
        "section_trip": "Organisation & trip",
        "section_trip_desc": "Company, project, date and the trip this collection belongs to",
        "section_waste": "Waste collected",
        "section_waste_desc": "Amount and a photo for each waste type",
        "section_waste_desc_trip": "Amounts and photos for the trip assignment's waste types"
      },
      "waste_type_form": {
        "section_details": "Waste type details",
        "section_details_desc": "Name and status",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this waste type belongs to"
      },
      "zone_form": {
        "drawer_desc": "Fill in the steps below; required fields are marked *.",
        "section_details": "Zone details",
        "section_details_desc": "Name, status and notes",
        "section_location_desc": "Continent down to the city this zone is in",
        "section_organisation": "Organisation",
        "section_organisation_desc": "Company and project this zone belongs to"
      }
    },
    "common": {
      "search_menus": "Search menus…",
      "admin_panel": "Admin panel",
      "sign_out": "Sign out",
      "workspace_tabs": {
        "label": "Open pages",
        "close": "Close tab",
        "close_others": "Close other tabs",
        "close_all": "Close all tabs",
        "untitled": "Page",
        "add": "Add",
        "edit": "Edit",
        "report": "Report"
      },
      "field_required": "This field is required."
    }
  }
};

export default redesignEN;
