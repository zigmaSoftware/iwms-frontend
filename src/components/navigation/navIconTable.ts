/* One unique icon per module and per submodule (navbar_design.md section 11,
   extended to every menu entry). No lucide icon and no emoji is used twice,
   so a module never looks like one of its pages. Keys are sidebarMenu
   nameKeys. Order: modules first, then pages grouped by their module. */
import {
  AlarmClock, AppWindow, ArrowLeftRight, Award, BadgeCheck, Blocks, Boxes, BriefcaseBusiness,
  Building, Building2, BusFront, CalendarDays, CalendarRange, CalendarSearch, CarFront, ChartColumn,
  ChartLine, ChartPie, CircleCheck, ClipboardList, Compass, Contact, Container, Crown, Cylinder,
  Database, DoorOpen, Earth, Factory, FileSearch, FileText, Flag, FolderKanban, Fuel, Gauge, Globe,
  Grid3x3, Hammer, HandHeart, Headset, Hexagon, History, House, HousePlus, IdCard, KeyRound,
  Landmark, LandPlot, LayoutDashboard, LayoutTemplate, Leaf, ListTodo, LockKeyhole, LogIn, Map,
  MapPin, MapPinned, Megaphone, MessageCircleHeart, MessageSquareText, MessageSquareWarning,
  MessagesSquare, Monitor, MonitorCog, MonitorSmartphone, MousePointerClick, Navigation, Network,
  Package, PackageCheck, RadioTower, Recycle, Repeat, Route, Ruler, Scale, ScrollText, SearchCheck,
  ShieldCheck, ShieldUser, Shuffle, Signpost, SquareUser, Sun, Tags, Timer, Trash2, Trees, Truck,
  UserCog, UserPlus, UserRoundPlus, UserSearch, Users, Warehouse, Waypoints, Weight, Wrench,
  // Spare pool for menu entries added later (see SPARE below).
  Anchor, Atom, Bell, Bike, Bolt, Bookmark, Brain, Briefcase, Cable, Camera, Cloud, Coins, Cpu,
  Diamond, Feather, Flame, Gem, Gift, Heart, Key, Lamp, Layers, Lightbulb, Magnet, Mountain, Palette,
  Plug, Puzzle, Rocket, Sailboat, Shapes, Snowflake, Sparkles, Star, Target, Tent, Ticket, Umbrella,
  Zap, type LucideIcon,
} from "lucide-react";

export type IconDef = readonly [LucideIcon, string];

export const ICON_TABLE: Record<string, IconDef> = {
  // ── Modules ───────────────────────────────────────────────────────────
  "admin.nav.superadmin_dashboard": [Crown, "👑"],
  "admin.nav.admin_dashboard": [LayoutDashboard, "🏠"],
  "admin.nav.vehicle_status_dashboard": [Gauge, "🚦"],
  "admin.nav.attendance": [CircleCheck, "✅"],
  "admin.nav.superAdmin_masters": [ShieldCheck, "🛡️"],
  "admin.nav.common_masters": [Globe, "🌐"],
  "admin.nav.location_masters": [MapPin, "📍"],
  "admin.nav.leader_management": [Landmark, "🏛️"],
  "admin.nav.waste_masters": [Recycle, "♻️"],
  "admin.nav.screen_management": [MonitorCog, "🖥️"],
  "admin.nav.role_management": [UserCog, "🎭"],
  "admin.nav.staff_management": [Users, "👥"],
  "admin.nav.customer_masters": [Contact, "🤝"],
  "admin.nav.complaint_masters": [MessagesSquare, "🗨️"],
  "admin.nav.complaint_management": [MessageSquareWarning, "💬"],
  "admin.nav.transport_masters": [Truck, "🚚"],
  "admin.nav.schedule_setup": [CalendarDays, "🗓️"],
  "admin.nav.schedule_operations": [Compass, "🧭"],
  "admin.nav.waste_reports": [ChartColumn, "📊"],
  "admin.nav.audits": [SearchCheck, "🔍"],
  "admin.nav.fleet_reports": [Container, "🚛"],
  "admin.nav.workforce_management": [Scale, "⚖️"],

  // ── SuperAdmin Masters ────────────────────────────────────────────────
  "admin.nav.company": [Building2, "🏢"],
  "admin.nav.project": [FolderKanban, "📁"],
  // ── Common Masters ────────────────────────────────────────────────────
  "admin.nav.continent": [Earth, "🌍"],
  "admin.nav.country": [Flag, "🚩"],
  "admin.nav.state": [LandPlot, "🏞️"],
  // ── Location Masters ──────────────────────────────────────────────────
  "admin.nav.district": [Signpost, "🪧"],
  "admin.nav.city": [Building, "🏙️"],
  "admin.nav.zone": [Hexagon, "🔷"],
  "admin.nav.ward": [Grid3x3, "🔲"],
  "admin.nav.panchayat": [Trees, "🌳"],
  "admin.nav.plant": [Factory, "🏭"],
  // ── Leader Management ─────────────────────────────────────────────────
  "admin.nav.panchayat_leader": [HandHeart, "🙋"],
  "admin.nav.district_leader": [Award, "🏅"],
  // ── Waste Masters ─────────────────────────────────────────────────────
  "admin.nav.property": [HousePlus, "🏡"],
  "admin.nav.sub_property": [DoorOpen, "🚪"],
  "admin.nav.bin_creation": [Cylinder, "🪣"],
  "common.waste_type": [Leaf, "🍂"],
  // ── Screen Management ─────────────────────────────────────────────────
  "admin.nav.main_screen_type": [AppWindow, "🪟"],
  "admin.nav.main_screen": [Monitor, "💻"],
  "admin.nav.user_screen": [MonitorSmartphone, "📱"],
  "admin.nav.user_screen_action": [MousePointerClick, "🖱️"],
  "admin.nav.companywise_user_screen_permission": [KeyRound, "🔑"],
  "admin.nav.app_modules": [Blocks, "🧱"],
  // ── Role Management ───────────────────────────────────────────────────
  "admin.nav.user_type": [IdCard, "🪪"],
  "admin.nav.staff_user_type": [SquareUser, "👷"],
  "admin.nav.project_staff_hierarchy": [Network, "🪜"],
  // ── Staff Management ──────────────────────────────────────────────────
  "admin.nav.department": [BriefcaseBusiness, "💼"],
  "admin.nav.designation": [BadgeCheck, "🎖️"],
  "admin.nav.staff_creation": [UserPlus, "🧑‍💼"],
  "admin.nav.staff_access_configuration": [LockKeyhole, "🔐"],
  // ── Customer Masters ──────────────────────────────────────────────────
  "admin.nav.customer_creation": [UserRoundPlus, "➕"],
  "admin.nav.customer_access_configuration": [ShieldUser, "🛂"],
  // ── Complaint Masters / Management ────────────────────────────────────
  "admin.nav.complaint_types": [Tags, "🏷️"],
  "admin.nav.complaint_desk": [Headset, "🎧"],
  "admin.nav.my_tasks": [ListTodo, "📝"],
  "admin.nav.feedback": [MessageCircleHeart, "💌"],
  "admin.nav.complaints_report": [Megaphone, "📣"],
  // ── Transport Masters ─────────────────────────────────────────────────
  "admin.nav.vehicle_type": [CarFront, "🚗"],
  "admin.nav.vehicle_creation": [BusFront, "🚐"],
  "admin.nav.fuel": [Fuel, "⛽"],
  "admin.nav.spare_category": [Boxes, "🗃️"],
  "admin.nav.spare_item": [Package, "📦"],
  "admin.nav.spare_stock": [Warehouse, "🏬"],
  "admin.nav.spare_issues": [ArrowLeftRight, "🔄"],
  "admin.nav.tyre_battery": [Hammer, "🛠️"],
  // ── Schedule Setup ────────────────────────────────────────────────────
  "admin.nav.staff_template": [LayoutTemplate, "🧩"],
  "admin.nav.alternative_staff_template": [Shuffle, "🔀"],
  "admin.nav.collection_point": [MapPinned, "📌"],
  "admin.nav.trip_plans": [Route, "🛣️"],
  // ── Daily Operations (doc table) ──────────────────────────────────────
  "admin.nav.daily_trip_plan": [ClipboardList, "📋"],
  "admin.nav.daily_trip_tracking": [RadioTower, "📡"],
  "admin.nav.static_route_map": [Map, "🗺️"],
  "admin.nav.bin_collection_event": [Trash2, "🗑️"],
  "admin.nav.waste_collected_data": [House, "🏘️"],
  "admin.nav.daily_trip_log": [ScrollText, "📜"],
  "Weighbridge Weighment": [Weight, "🏋️"],
  "Vehicle Breakdown": [Wrench, "🔧"],
  "admin.nav.trip_retrip_request": [Repeat, "🔁"],
  "Extra Collection Requests": [Magnet, "🧲"],
  "Trip Delays": [Timer, "⏱️"],
  "First Collection Delay": [AlarmClock, "⏰"],
  // ── Waste Reports ─────────────────────────────────────────────────────
  "Daily Waste Comparison": [ChartLine, "📈"],
  "admin.nav.monthly_waste_comparison": [CalendarRange, "📅"],
  // ── Audits ────────────────────────────────────────────────────────────
  "admin.nav.audit_dashboard": [ChartPie, "🧮"],
  "admin.nav.common_audit": [FileSearch, "🗂️"],
  "admin.nav.login_audit": [LogIn, "🔓"],
  "admin.nav.user_access_audit": [UserSearch, "🕵️"],
  "admin.nav.static_route_audit": [Waypoints, "🛤️"],
  "admin.nav.complaint_audit": [MessageSquareText, "🧐"],
  "admin.nav.db_change_audit": [Database, "🗄️"],
  // ── Fleet & Reports ───────────────────────────────────────────────────
  "admin.nav.vehicle_tracking": [Navigation, "🛰️"],
  "admin.nav.vehicle_history": [History, "🕰️"],
  "admin.nav.trip_summary": [FileText, "🧾"],
  "admin.nav.monthly_distance": [Ruler, "📏"],
  "admin.nav.waste_collected_summary": [PackageCheck, "🧺"],
  // ── Weighbridge Management ────────────────────────────────────────────
  "admin.nav.day_report": [Sun, "☀️"],
  "admin.nav.date_report": [CalendarSearch, "📇"],
};

/** Unused icons handed out, in order, to menu entries not in the table. */
export const SPARE: IconDef[] = [
  [Rocket, "🚀"], [Star, "⭐"], [Target, "🎯"], [Lightbulb, "💡"], [Puzzle, "🎲"], [Gem, "💎"],
  [Bell, "🔔"], [Bookmark, "🔖"], [Coins, "🪙"], [Layers, "🥞"], [Sparkles, "✨"], [Zap, "⚡"],
  [Flame, "🔥"], [Cloud, "☁️"], [Mountain, "⛰️"], [Anchor, "⚓"], [Atom, "⚛️"], [Bike, "🚲"],
  [Bolt, "🔩"], [Brain, "🧠"], [Briefcase, "👜"], [Cable, "🔌"], [Camera, "📷"], [Cpu, "🔬"],
  [Diamond, "🔶"], [Feather, "🪶"], [Gift, "🎁"], [Heart, "❤️"], [Key, "🗝️"], [Lamp, "🪔"],
  [Palette, "🎨"], [Plug, "🔋"], [Sailboat, "⛵"], [Shapes, "🔺"], [Snowflake, "❄️"],
  [Tent, "⛺"], [Ticket, "🎟️"], [Umbrella, "☂️"],
];
