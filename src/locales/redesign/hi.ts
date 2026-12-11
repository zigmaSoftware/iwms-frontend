/* Hindi labels added by the UI redesign (UI_REDESIGN_PLAN.md).
   Kept apart from hi.ts and merged in by locales/index.ts → loadLocale;
   keys already defined in hi.ts always win. */
const redesignHI = {
  "translation": {
    "admin": {
      "app_modules": {
        "key": "कुंजी",
        "label": "लेबल",
        "no_add_note": "यहाँ मॉड्यूल जोड़े या हटाए नहीं जा सकते। हर मॉड्यूल ऐप के भीतर मौजूद स्क्रीन और रूट से जुड़ा है, इसलिए यहाँ बनाया गया मॉड्यूल हर ड्रॉपडाउन में दिखेगा पर कहीं नहीं ले जाएगा। नए लोगों को यह मिलने से रोकने के लिए इसे निष्क्रिय करें।",
        "opens": "खुलता है",
        "screens": "स्क्रीन",
        "subtitle": "मोबाइल बिल्ड में हर ऐप के लिए एक पंक्ति। स्टाफ़ (या ग्राहक) एक्सेस कॉन्फ़िगरेशन में मोबाइल ऐप एक्सेस के अंतर्गत मॉड्यूल दें; उसके भीतर लोग क्या कर सकते हैं, यह सामान्य स्क्रीन अनुमतियों से तय होता है।",
        "surface": "सतह",
        "title": "ऐप मॉड्यूल",
        "toggle_active": "सक्रिय / निष्क्रिय करने के लिए क्लिक करें"
      },
      "bin": {
        "group_organisation": "संगठन",
        "stat_with_qr": "QR कोड सहित"
      },
      "bin_collection_event": {
        "section_gps": "स्थान और टिप्पणियाँ",
        "section_gps_desc": "बिन दर्ज करते समय ड्राइवर कहाँ था।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह घटना जिस कंपनी और परियोजना की है।",
        "section_outcome": "संग्रह परिणाम",
        "section_outcome_desc": "इस बिन की स्थिति, वजन और फ़ोटो साक्ष्य।",
        "section_trip": "यात्रा और बिन",
        "section_trip_desc": "तारीख और यात्रा चुनें, फिर संग्रह बिंदु; बिन स्टॉप के अनुसार भर जाता है।"
      },
      "bin_form": {
        "section_coordinates": "निर्देशांक",
        "section_coordinates_desc": "डिफ़ॉल्ट रूप से संग्रह बिंदु का स्थान; बिन कहीं और हो तो बदलें",
        "section_details": "बिन विवरण",
        "section_details_desc": "क्षमता, प्रकार, कचरा प्रकार, नाम और स्थिति",
        "section_location": "स्थान",
        "section_location_desc": "ज़िला और शहर से वार्ड और संग्रह बिंदु तक",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह बिन जिस कंपनी और परियोजना का है"
      },
      "city_form": {
        "drawer_desc": "नीचे दिए चरण भरें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "शहर विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_location_desc": "महाद्वीप से उस ज़िले तक जिसमें यह शहर है",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह शहर जिस कंपनी और परियोजना का है"
      },
      "collection_point": {
        "drawer_desc": "इस संग्रह बिंदु का स्थान, निर्देशांक और बिन; आवश्यक फ़ील्ड * से चिह्नित हैं।"
      },
      "company_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "कंपनी विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_logo_desc": "इस कंपनी के लिए ऐप हेडर में दिखाया जाता है"
      },
      "complaint": {
        "category": {
          "add_category": "श्रेणी जोड़ें",
          "add_subcategory": "उपश्रेणी जोड़ें",
          "categories": "श्रेणियाँ",
          "empty": "कोई श्रेणी नहीं मिली",
          "empty_subcategories": "इस श्रेणी के लिए कोई उपश्रेणी नहीं मिली",
          "select_hint": "उसकी उपश्रेणियाँ प्रबंधित करने के लिए ऊपर एक श्रेणी चुनें।",
          "subcategory_count": "उपश्रेणियाँ",
          "title": "श्रेणियाँ और उपश्रेणियाँ"
        },
        "feedback": {
          "avg_rating": "औसत रेटिंग",
          "empty": "कोई प्रतिक्रिया नहीं मिली",
          "not_solved": "हल नहीं हुआ",
          "search": "प्रतिक्रिया खोजें...",
          "solved": "समस्या हल हुई",
          "subtitle": "समाधान के बाद ली गई नागरिक प्रतिक्रिया",
          "title": "शिकायत प्रतिक्रिया"
        },
        "form": {
          "drawer_desc": "शिकायत टिकट सेटअप",
          "section_details": "विवरण",
          "section_details_desc": "कोड, नाम और डिफ़ॉल्ट।",
          "section_escalation_desc": "परियोजना के स्टाफ़ पदानुक्रम के हर स्तर के लिए समाधान-समय।",
          "section_organisation": "संगठन",
          "section_organisation_desc": "यह रिकॉर्ड जिस कंपनी और परियोजना का है।",
          "section_settings": "सेटिंग्स",
          "section_settings_desc": "स्थिति और व्यवहार विकल्प।",
          "section_sla_details_desc": "यह नियम किन शिकायतों पर लागू होता है।"
        },
        "master": {
          "any": "कोई भी",
          "col_allow_reopen": "फिर से खोलने दें",
          "col_default_department": "डिफ़ॉल्ट विभाग",
          "col_default_priority": "डिफ़ॉल्ट प्राथमिकता",
          "col_module": "मॉड्यूल",
          "col_working_hours": "कार्य समय",
          "requires_location": "स्थान आवश्यक",
          "requires_media": "मीडिया आवश्यक",
          "source": "स्रोत",
          "subtitle": "शिकायत टिकट सेटअप"
        },
        "ticket": {
          "add": "टिकट जोड़ें",
          "address": "पता",
          "assigned_staff": "सौंपा गया स्टाफ़",
          "col_assignment": "असाइनमेंट",
          "col_ticket": "टिकट",
          "empty": "कोई टिकट नहीं मिला",
          "escalated": "एस्केलेट किया गया",
          "escalated_to": "एस्केलेट किया गया को",
          "escalation_level": "एस्केलेशन स्तर",
          "next_escalation": "अगला एस्केलेशन",
          "operational_context": "परिचालन संदर्भ",
          "overdue": "समय-सीमा पार",
          "priority": "प्राथमिकता",
          "search": "टिकट खोजें",
          "subtitle": "दर्ज शिकायतों और परिचालन कार्यों पर नज़र रखें",
          "tickets": "टिकट",
          "title_label": "शीर्षक",
          "unassigned": "असाइन नहीं",
          "waste_type": "कचरा प्रकार"
        }
      },
      "complaint_audit": {
        "assigned_to": "किसे सौंपा गया",
        "closed_at": "बंद होने का समय",
        "completed_at": "पूरा होने का समय",
        "feedback_rating": "प्रतिक्रिया रेटिंग",
        "first_resolved_after": "पहली बार हल होने में",
        "group_complaint": "शिकायत",
        "group_history": "दोबारा खुलना और एस्केलेशन",
        "group_resolution": "समाधान",
        "last_reopen_reason": "दोबारा खोलने का अंतिम कारण",
        "priority": "प्राथमिकता",
        "reporter": "रिपोर्ट करने वाला",
        "source": "स्रोत"
      },
      "continent_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "महाद्वीप विवरण",
        "section_details_desc": "नाम और स्थिति"
      },
      "country_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "देश विवरण",
        "section_details_desc": "महाद्वीप, नाम, डायलिंग कोड, मुद्रा और स्थिति"
      },
      "customer_access_config": {
        "app_screens": "ऐप स्क्रीन",
        "configured": "कॉन्फ़िगर किया गया",
        "customers": "ग्राहक",
        "no_app_access": "ऐप एक्सेस नहीं",
        "screens_desc": "साइन इन करने के बाद दिखने वाली ऐप स्क्रीन।",
        "subtitle": "ग्राहक किस ऐप में साइन इन कर सकता है और अंदर कौन-सी स्क्रीन देखता है।"
      },
      "customer_creation": {
        "group_address": "पता",
        "group_contact": "संपर्क और लॉगिन",
        "group_organisation": "संगठन",
        "group_property": "संपत्ति और कचरा"
      },
      "daily_trip_assignment": {
        "approval_status": "स्वीकृति स्थिति",
        "auto_generate_at": "स्वतः बनाने का समय",
        "auto_generate_hint": "यह निर्धारित निर्माण समय है। यात्रा शुरू होने का समय यात्रा योजना या दैनिक यात्रा रिकॉर्ड में अलग से तय होता है।",
        "auto_generate_title": "दैनिक यात्राएँ स्वतः बनाएँ",
        "breakdown": "खराबी",
        "breakdown_pending": "खराबी लंबित",
        "collection_type": "संग्रह प्रकार",
        "crew_vehicle": "दल / वाहन",
        "delays": "देरी",
        "driver": "ड्राइवर",
        "empty": "कोई यात्रा असाइनमेंट नहीं मिला। डेटा लोड करने के लिए कंपनी और परियोजना चुनें।",
        "enabled": "सक्षम",
        "group_crew": "दल और वाहन",
        "group_events": "घटनाएँ",
        "group_timing": "समय",
        "group_trip": "यात्रा",
        "list_subtitle": "निर्धारित संग्रह बिंदुओं के साथ दैनिक यात्रा योजनाएँ प्रबंधित करें",
        "list_title": "दैनिक यात्रा योजनाएँ",
        "needs_attention": "ध्यान देना ज़रूरी",
        "new_plan": "नई दैनिक यात्रा योजना",
        "no_collection_today": "आज कोई संग्रह नहीं",
        "operator": "ऑपरेटर",
        "retrip": "री-ट्रिप",
        "retrip_pending": "री-ट्रिप लंबित",
        "run_scheduler": "शेड्यूलर चलाएँ",
        "running": "चल रहा है...",
        "search_placeholder": "असाइनमेंट खोजें...",
        "section_coverage": "कवरेज और कचरा प्रकार",
        "section_coverage_desc": "इस यात्रा का क्षेत्र और इसमें एकत्र किए जाने वाले कचरा प्रकार।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह यात्रा जिस कंपनी और परियोजना की है।",
        "section_schedule": "समय-सारिणी और दल",
        "section_schedule_desc": "यात्रा कब चलती है, किस योजना पर और कौन काम करता है।",
        "section_status": "स्थिति और टिप्पणियाँ",
        "section_status_desc": "यात्रा की प्रगति और दल के लिए टिप्पणियाँ।",
        "service_notice": "सेवा सूचना",
        "stop_progress": "स्टॉप प्रगति",
        "trips": "यात्राएँ",
        "vehicle": "वाहन"
      },
      "daily_trip_collection_point": {
        "collection_group": "संग्रह",
        "section_collection": "संग्रह स्थिति",
        "section_collection_desc": "बिन एकत्र हुआ या नहीं, कब, किसने और कितना।",
        "section_exception": "छोड़ने / चूकने का विवरण",
        "section_exception_desc": "स्टॉप क्यों छोड़ा या चूका गया और कहाँ रिपोर्ट किया गया।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह स्टॉप जिस कंपनी और परियोजना का है।",
        "section_stop": "यात्रा और स्टॉप",
        "section_stop_desc": "यात्रा, संग्रह बिंदु और एकत्र करने वाला बिन।",
        "stat_exceptions": "छोड़ा / चूका",
        "stat_open": "लंबित / प्रगति में"
      },
      "daily_trip_log": {
        "breakdown": "खराबी",
        "col": {
          "route_plan": "रूट / योजना"
        },
        "extra_operators": "अतिरिक्त ऑपरेटर",
        "kpi": {
          "unverified_count": "{{count}} सत्यापन की प्रतीक्षा में"
        },
        "progress": {
          "pending": "लंबित",
          "skipped": "छोड़ा गया",
          "visited": "पहुँचे"
        },
        "report_stat_of_total": "{{total}} में से एकत्र"
      },
      "department_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "विभाग विवरण",
        "section_details_desc": "नाम, कोड, स्थिति और विवरण"
      },
      "designation_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "पदनाम विवरण",
        "section_details_desc": "नाम, विभाग, स्थिति और विवरण"
      },
      "district_form": {
        "drawer_desc": "नीचे दिए चरण भरें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "ज़िला विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_location_desc": "महाद्वीप, देश और राज्य जिसमें यह ज़िला है",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह ज़िला जिस कंपनी और परियोजना का है"
      },
      "district_leader_form": {
        "section_login": "नेता और लॉगिन",
        "section_login_desc": "नाम, संपर्क, लॉगिन विवरण और स्थिति",
        "section_organisation": "संगठन",
        "section_organisation_desc": "कंपनी, परियोजना और वह ज़िला जिसका यह नेता है"
      },
      "fuel": {
        "drawer_desc": "वाहनों द्वारा उपयोग किए जाने वाले ईंधन प्रकार।",
        "section_details": "ईंधन विवरण",
        "section_details_desc": "ईंधन प्रकार का नाम, विवरण और स्थिति।"
      },
      "household_pickup_event": {
        "created_at": "दर्ज करने का समय",
        "section_collection": "संग्रह दल",
        "section_collection_desc": "संग्रहकर्ता और वाहन",
        "section_household": "घरेलू",
        "section_household_desc": "ग्राहक, ज़ोन और संपत्ति",
        "section_pickup": "पिकअप",
        "section_pickup_desc": "कब, कितना और कचरे का स्रोत"
      },
      "login_audit": {
        "last_activity": "अंतिम गतिविधि",
        "logout_at": "लॉग आउट का समय",
        "reason": "कारण",
        "stat_active": "सक्रिय सत्र",
        "stat_failed": "असफल लॉगिन",
        "stat_timed_out": "समय समाप्त / अवधि पूरी",
        "stat_total": "लॉगिन",
        "user_agent": "यूज़र एजेंट"
      },
      "main_screen_form": {
        "drawer_desc": "मुख्य स्क्रीन नेविगेशन मेनू का दूसरा स्तर हैं।",
        "section_details": "मुख्य स्क्रीन विवरण",
        "section_details_desc": "यह किस मेनू समूह में है और इसका लेबल क्या है।"
      },
      "main_screen_type_form": {
        "drawer_desc": "मुख्य स्क्रीन प्रकार नेविगेशन मेनू में मुख्य स्क्रीन को समूहित करते हैं।",
        "section_details": "प्रकार विवरण",
        "section_details_desc": "शीर्ष-स्तर का मेनू समूह और क्या यह उपयोग में है।"
      },
      "panchayat_form": {
        "drawer_desc": "नीचे दिए चरण भरें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "PLB विवरण",
        "section_details_desc": "नाम, सहमत वजन और स्थिति",
        "section_geo": "भौगोलिक स्थान",
        "section_geo_desc": "केंद्र बिंदु और जियोफ़ेंस आकार",
        "section_location_desc": "राज्य, ज़िला और शहर जिसमें यह PLB है",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह PLB जिस कंपनी और परियोजना का है"
      },
      "panchayat_leader_form": {
        "section_login": "नेता और लॉगिन",
        "section_login_desc": "नाम, संपर्क, लॉगिन विवरण और स्थिति",
        "section_organisation": "संगठन",
        "section_organisation_desc": "कंपनी, परियोजना और वह PLB जिसका यह नेता है"
      },
      "panchayat_list": {
        "agreed_weight": "सहमत वजन",
        "agreement": "समझौता"
      },
      "plant_form": {
        "drawer_desc": "नीचे दिए चरण भरें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "प्लांट विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_location_desc": "प्लांट कहाँ है; साइट पर होने पर स्वतः पहचान का उपयोग करें",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह प्लांट जिस कंपनी और परियोजना की सेवा करता है"
      },
      "plant_list": {
        "coordinates": "निर्देशांक"
      },
      "project_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_admin": "कंपनी एडमिन लॉगिन",
        "section_details": "परियोजना विवरण",
        "section_details_desc": "कंपनी, नाम, स्थिति और विवरण",
        "section_gps": "GPS एकीकरण",
        "section_gps_desc": "वाहन ट्रैकिंग API एंडपॉइंट और Vamosys प्रमाणीकरण पैरामीटर",
        "section_integrations": "तौल और उपस्थिति",
        "section_integrations_desc": "वेइब्रिज और उपस्थिति सिंक एंडपॉइंट",
        "section_logo_desc": "ग्राहक QR स्टिकर पर छपता है"
      },
      "project_staff_hierarchy": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "field_required": "यह फ़ील्ड आवश्यक है",
        "section_chain": "रिपोर्टिंग क्रम",
        "section_chain_desc": "परियोजना, भूमिका, किसे रिपोर्ट करता है और उसका स्तर",
        "section_settings": "एस्केलेशन और स्थिति",
        "section_settings_desc": "क्या यह स्तर शिकायत एस्केलेशन में भाग लेता है"
      },
      "property_form": {
        "section_details": "संपत्ति विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह संपत्ति जिस कंपनी और परियोजना की है"
      },
      "reports": {
        "trip_summary": {
          "filters": {
            "date_range": "तारीख सीमा"
          },
          "subtitle": "एक वाहन के लिए समय सीमा में यात्राएँ, ओडोमीटर रीडिंग और आवाजाही की गिनती"
        },
        "waste_summary": {
          "stat_all_clear": "सब ठीक",
          "stat_month_total": "माह का कुल",
          "stat_review": "समीक्षा आवश्यक"
        }
      },
      "spare_category": {
        "drawer_desc": "स्पेयर-पार्ट श्रेणियाँ और उनकी इकाइयाँ।",
        "section_details": "श्रेणी विवरण",
        "section_details_desc": "श्रेणी का नाम, माप की इकाई और स्थिति।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह श्रेणी जिस कंपनी और परियोजना की है।",
        "stat_categories": "श्रेणियाँ",
        "stat_units": "उपयोग की गई इकाइयाँ"
      },
      "spare_issue": {
        "drawer_desc": "वाहन को स्पेयर जारी करें या स्टॉक में वापसी दर्ज करें।",
        "exceeds_stock": "मात्रा उपलब्ध स्टॉक से अधिक है।",
        "remarks": "टिप्पणियाँ",
        "section_notes": "टिप्पणियाँ और स्थिति",
        "section_notes_desc": "वैकल्पिक टिप्पणियाँ और रिकॉर्ड स्थिति।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "इस लेन-देन के लिए कंपनी और परियोजना।",
        "section_transaction": "लेन-देन",
        "section_transaction_desc": "जारी या लौटाई गई वस्तु का वाहन, वस्तु, तारीख, प्रकार और मात्रा।",
        "stat_issued_qty": "जारी मात्रा",
        "stat_returned_qty": "लौटाई गई मात्रा",
        "stat_transactions": "लेन-देन",
        "type_issue": "जारी करें",
        "type_return": "वापसी",
        "vehicle": "वाहन"
      },
      "spare_item": {
        "category": "श्रेणी",
        "drawer_desc": "स्पेयर-पार्ट वस्तुएँ, कोड और पुनः ऑर्डर स्तर।",
        "section_details": "वस्तु विवरण",
        "section_details_desc": "नाम, कोड, पुनः ऑर्डर स्तर और स्थिति।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "कंपनी, परियोजना और वह श्रेणी जिसकी यह वस्तु है।",
        "stat_categories": "श्रेणियाँ",
        "stat_items": "वस्तुएँ"
      },
      "spare_stock": {
        "drawer_desc": "स्पेयर-पार्ट खरीद दर्ज करें; यह वर्तमान स्टॉक में जुड़ती है।",
        "movement": "स्टॉक आवाजाही",
        "remarks": "टिप्पणियाँ",
        "section_document": "दस्तावेज़ और टिप्पणियाँ",
        "section_document_desc": "खरीद दस्तावेज़, टिप्पणियाँ और रिकॉर्ड स्थिति।",
        "section_item": "वस्तु",
        "section_item_desc": "प्राप्त श्रेणी और वस्तु; कोड और इकाई स्वतः भरते हैं।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "स्टॉक प्राप्त करने वाली कंपनी और परियोजना।",
        "section_receipt": "रसीद",
        "section_receipt_desc": "इस खरीद की तारीख, मात्रा, मूल्य और आपूर्तिकर्ता।",
        "stat_categories": "श्रेणियाँ",
        "stat_purchase_value": "खरीद मूल्य",
        "stat_purchases": "खरीद",
        "stat_received_qty": "प्राप्त मात्रा",
        "view_document": "दस्तावेज़ देखें"
      },
      "staff_access_configuration": {
        "app_module": "मोबाइल ऐप",
        "scope": "एक्सेस दायरा",
        "section_basic_desc": "कंपनी, परियोजना और वह कर्मचारी जिसके लिए यह एक्सेस है",
        "section_login_desc": "साइन-इन विवरण और भूमिका",
        "stat_mobile_access": "मोबाइल ऐप एक्सेस",
        "username": "यूज़रनेम"
      },
      "staff_creation": {
        "department": "विभाग",
        "placement": "स्थान",
        "section_address": "पता",
        "section_address_desc": "वर्तमान और स्थायी पता",
        "section_contact_desc": "इस स्टाफ़ सदस्य से कैसे संपर्क करें",
        "section_official_desc": "संगठन, भूमिका, साइन-इन और रोज़गार विवरण",
        "section_personal_desc": "व्यक्तिगत विवरण"
      },
      "staff_template": {
        "crew_group": "दल",
        "section_crew": "दल",
        "section_crew_desc": "इस टेम्पलेट पर ड्राइवर, ऑपरेटर और अतिरिक्त ऑपरेटर।",
        "section_scope": "कंपनी और परियोजना",
        "section_scope_desc": "यह दल टेम्पलेट किस कंपनी और परियोजना का है।",
        "stat_with_extra": "अतिरिक्त ऑपरेटर सहित"
      },
      "staff_user_type": {
        "contractor_roles": "ठेकेदार भूमिकाएँ"
      },
      "staff_user_type_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "भूमिका विवरण",
        "section_details_desc": "उपयोगकर्ता प्रकार, स्टाफ़ भूमिका और स्थिति"
      },
      "state_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "राज्य विवरण",
        "section_details_desc": "महाद्वीप, देश, नाम, लेबल और स्थिति"
      },
      "sub_property_form": {
        "section_details": "उप-संपत्ति विवरण",
        "section_details_desc": "मूल संपत्ति, नाम और स्थिति",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह उप-संपत्ति जिस कंपनी और परियोजना की है"
      },
      "trip_delay_report": {
        "acknowledge": "स्वीकार करें",
        "acknowledged_at": "स्वीकार करने का समय",
        "acknowledged_by": "स्वीकार करने वाला",
        "coordinates": "निर्देशांक",
        "delay": "देरी",
        "delay_reason": "देरी का कारण",
        "delay_time": "देरी का समय",
        "empty": "कोई देरी रिपोर्ट नहीं हुई।",
        "est_delay": "अनुमानित देरी",
        "estimated_delay": "अनुमानित देरी (मिनट) — वैकल्पिक",
        "evidence": "साक्ष्य",
        "evidence_image": "साक्ष्य चित्र",
        "form_desc": "चल रही यात्रा में रुकावट दर्ज करें। वाहन यात्रा पर ही रहता है — बदलने की ज़रूरत हो तो वाहन खराबी का उपयोग करें।",
        "form_title": "यात्रा देरी रिपोर्ट करें",
        "group_delay": "देरी",
        "group_review": "समीक्षा",
        "latitude": "अक्षांश",
        "location": "स्थान",
        "location_optional": "स्थान (वैकल्पिक)",
        "longitude": "देशांतर",
        "mark_resolved": "हल के रूप में चिह्नित करें",
        "reason": "कारण",
        "remarks": "टिप्पणियाँ",
        "report_delay": "देरी रिपोर्ट करें",
        "reported_at": "रिपोर्ट का समय",
        "reported_by": "रिपोर्ट करने वाला",
        "resolved_at": "हल होने का समय",
        "search": "देरी खोजें…",
        "section_delay": "देरी विवरण",
        "section_delay_desc": "यात्रा किस कारण, कहाँ रुकी और फ़ोटो साक्ष्य।",
        "section_scope": "दायरा",
        "section_scope_desc": "यात्रा जिस कंपनी और परियोजना की है।",
        "section_trip": "यात्रा",
        "section_trip_desc": "आज की खुली यात्राओं में से एक चुनें; वाहन और दल स्वतः भरते हैं।",
        "stat_total": "देरी",
        "subtitle": "ड्राइवरों द्वारा रिपोर्ट की गई रुकावटें जिनसे वाहन सड़क से नहीं हटा",
        "supervisor_remarks": "सुपरवाइज़र की टिप्पणियाँ",
        "title": "यात्रा देरी",
        "trip": "यात्रा",
        "trip_assignment": "यात्रा असाइनमेंट"
      },
      "trip_retrip_request": {
        "approve": "री-ट्रिप (स्वीकृत करें)",
        "area": "क्षेत्र",
        "decision_window": "निर्णय समय-सीमा",
        "describe_reason": "कारण बताएँ",
        "details_optional": "विवरण (वैकल्पिक)",
        "driver_auto": "ड्राइवर (स्वतः भरा)",
        "empty": "कोई री-ट्रिप अनुरोध नहीं मिला।",
        "expires_at": "समाप्ति का समय",
        "form_desc": "बचे हुए स्टॉप के साथ चल रही यात्रा समाप्त करने का अनुरोध करें। सुपरवाइज़र के स्वीकृत या अस्वीकार करने तक यात्रा प्रगति में रहती है।",
        "group_request": "अनुरोध",
        "group_review": "समीक्षा",
        "group_trip": "यात्रा",
        "location_vehicle": "स्थान और वाहन",
        "new_trip": "प्रतिस्थापन यात्रा",
        "operator_auto": "ऑपरेटर (स्वतः भरा)",
        "panchayat": "पंचायत",
        "pending_split": "लंबित बिन / घर",
        "pending_stops": "लंबित स्टॉप",
        "pending_stops_hint": "स्वीकृति देते समय सुपरवाइज़र चुनता है कि इनमें से कौन आगे जाएँ।",
        "raise": "री-ट्रिप अनुरोध करें",
        "raise_request": "अनुरोध करें",
        "reason": "कारण",
        "reason_code": "कारण कोड",
        "reject": "अस्वीकार करें",
        "request": "अनुरोध",
        "requested_at": "अनुरोध का समय",
        "requested_by": "अनुरोधकर्ता",
        "review_remarks": "समीक्षा टिप्पणियाँ",
        "reviewed_at": "समीक्षा का समय",
        "reviewed_by": "समीक्षक",
        "scheduled_time": "निर्धारित समय",
        "search": "री-ट्रिप अनुरोध खोजें…",
        "section_reason": "कारण",
        "section_reason_desc": "बचे हुए स्टॉप इस यात्रा में क्यों पूरे नहीं हो सकते।",
        "section_scope": "दायरा",
        "section_scope_desc": "चल रही यात्रा की कंपनी और परियोजना।",
        "section_trip": "यात्रा",
        "section_trip_desc": "आज की खुली यात्रा चुनें; वाहन, दल और लंबित स्टॉप स्वतः भरते हैं।",
        "stat_total": "अनुरोध",
        "stat_urgent": "10 मिनट में समाप्त हो रहे",
        "subtitle": "बचे हुए स्टॉप के साथ यात्रा जल्दी समाप्त करने का अनुरोध करने वाले ड्राइवर",
        "title": "री-ट्रिप अनुरोध",
        "trip": "यात्रा",
        "trip_assignment": "यात्रा असाइनमेंट",
        "trip_date": "यात्रा तारीख",
        "trip_status": "यात्रा स्थिति",
        "type": "प्रकार",
        "vehicle": "वाहन",
        "vehicle_auto": "वाहन (स्वतः भरा)",
        "ward": "वार्ड",
        "zone": "ज़ोन"
      },
      "trip_weighment": {
        "allocated": "आवंटित",
        "back_to_list": "सूची पर वापस",
        "earlier": "पिछला तौल",
        "edit_subtitle": "सहेजने पर नए मानों के साथ वजन फिर से बिनों में बाँटा जाता है।",
        "edit_title": "तौल संपादित करें",
        "empty": "कोई तौल दर्ज नहीं।",
        "entry_subtitle": "किसी यात्रा के लिए वेइब्रिज रीडिंग दर्ज करें। वजन उसके द्वितीयक बिनों में बराबर बाँटा जाता है।",
        "entry_title": "वेइब्रिज तौल प्रविष्टि",
        "gross": "सकल",
        "latest": "यात्रा पर नवीनतम",
        "less_bins_already_weighed": "पहले से तौले गए बिन घटाएँ",
        "less_previous": "पिछला घटाएँ",
        "net": "शुद्ध",
        "net_weight": "शुद्ध वजन",
        "new": "नया तौल",
        "not_subtracted": "घटाया नहीं गया",
        "per_bin": "प्रति बिन",
        "position": "स्थिति",
        "remarks": "टिप्पणियाँ",
        "search_placeholder": "यात्रा, टिकट, वेइब्रिज खोजें…",
        "section_bins": "इस तौल में द्वितीयक बिन",
        "section_bins_desc": "इस रीडिंग में शामिल एकत्र बिनों पर टिक करें; वजन उनमें बराबर बाँटा जाता है।",
        "section_bins_saved_desc": "सहेजा गया वजन बिनों में कैसे बाँटा गया।",
        "section_reading": "वेइब्रिज रीडिंग",
        "section_reading_desc": "पर्ची की फ़ोटो, कहाँ तौला गया और सकल/टेयर या शुद्ध वजन।",
        "section_trip": "यात्रा",
        "section_trip_desc": "तौली गई परियोजना, तारीख और यात्रा।",
        "slip": "पर्ची",
        "split_over_bins": "बिनों में बँटवारा",
        "stat_bins": "तौले गए बिन",
        "stat_net": "शुद्ध वजन",
        "stat_plant": "प्लांट तौल",
        "stat_total": "कुल तौल",
        "subtitle": "वेइब्रिज रीडिंग हर यात्रा के द्वितीयक बिनों में बराबर बँटी",
        "tare": "टेयर",
        "ticket_no": "टिकट सं.",
        "title": "वेइब्रिज तौल",
        "trip": "यात्रा",
        "type": "प्रकार",
        "waste_type": "कचरा प्रकार",
        "weighbridge": "वेइब्रिज",
        "weighbridge_name": "वेइब्रिज का नाम",
        "weighed_at": "तौलने का समय",
        "weights": "वजन"
      },
      "tyre_battery": {
        "drawer_desc": "वाहन की मरम्मत, टायर, बैटरी और सामान्य सर्विस।",
        "remarks": "टिप्पणियाँ",
        "section_document": "दस्तावेज़ और टिप्पणियाँ",
        "section_document_desc": "बिल या जॉब कार्ड, टिप्पणियाँ और रिकॉर्ड स्थिति।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "इस सर्विस रिकॉर्ड के लिए कंपनी और परियोजना।",
        "section_service": "सर्विस",
        "section_service_desc": "वाहन, सर्विस प्रकार, वस्तु, तारीख और लागत।",
        "stat_cost": "सर्विस लागत",
        "stat_repairs": "मरम्मत और सामान्य",
        "stat_services": "सर्विस रिकॉर्ड",
        "stat_tyre_battery": "टायर और बैटरी",
        "view_document": "दस्तावेज़ देखें"
      },
      "user_screen_action": {
        "drawer_desc": "कार्य (जोड़ें, संपादित करें, देखें …) स्क्रीन अनुमतियों में हर स्क्रीन के लिए दिए जाते हैं।",
        "section_details": "कार्य विवरण",
        "section_details_desc": "कार्य का प्रदर्शित नाम और ऐप द्वारा जाँचा जाने वाला वेरिएबल।"
      },
      "user_screen_form": {
        "drawer_desc": "यूज़र स्क्रीन मुख्य स्क्रीन के अंतर्गत सूचीबद्ध पेज हैं।",
        "section_details": "स्क्रीन विवरण",
        "section_details_desc": "इसका नाम, पेज का फ़ोल्डर और क्या यह उपयोग में है।",
        "section_placement": "स्थान",
        "section_placement_desc": "वह मुख्य स्क्रीन जिसके अंतर्गत यह स्क्रीन मेनू में दिखती है।"
      },
      "user_screen_permission": {
        "drawer_desc": "दायरा चुनें, फिर देने वाली स्क्रीन और कार्यों पर टिक करें।",
        "permission_type": "अनुमति प्रकार",
        "section_scope": "दायरा",
        "section_scope_desc": "कंपनी, परियोजना (या पूरी कंपनी) और दी जा रही अनुमति का प्रकार।",
        "section_screens": "स्क्रीन और कार्य",
        "section_screens_desc": "एक मुख्य स्क्रीन जोड़ें, फिर उसके द्वारा दी जाने वाली स्क्रीन और कार्यों पर टिक करें।"
      },
      "user_type_form": {
        "drawer_desc": "आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "उपयोगकर्ता प्रकार विवरण",
        "section_details_desc": "नाम और स्थिति"
      },
      "vehicle_breakdown": {
        "form": {
          "scope_desc": "वह कंपनी और परियोजना जिसके अंतर्गत खराबी रिपोर्ट की गई है।",
          "section_details_desc": "क्या हुआ, कब और वाहन कहाँ रुका।",
          "section_trip": "यात्रा और दल",
          "section_trip_desc": "आज की यात्रा चुनें; उसका वाहन और दल स्वतः भरते हैं।"
        },
        "stats": {
          "awaiting_approval": "स्वीकृति की प्रतीक्षा"
        }
      },
      "vehicle_creation": {
        "drawer_desc": "वाहन विवरण, असाइनमेंट और अनुपालन दस्तावेज़।"
      },
      "vehicle_repair": {
        "drawer_desc": "वाहन पर किए गए मरम्मत कार्य।",
        "section_notes": "टिप्पणियाँ और स्थिति",
        "section_notes_desc": "वैकल्पिक टिप्पणियाँ और रिकॉर्ड स्थिति।",
        "section_organisation": "संगठन",
        "section_organisation_desc": "कंपनी, परियोजना और मरम्मत किया गया वाहन।",
        "section_repair": "मरम्मत",
        "section_repair_desc": "तारीख, प्रकार, समस्या, वर्कशॉप और लागत।"
      },
      "vehicle_type": {
        "drawer_desc": "वाहन पंजीकरण में उपयोग होने वाली वाहन श्रेणियाँ।",
        "section_details": "वाहन प्रकार विवरण",
        "section_details_desc": "नाम, स्थिति और वैकल्पिक विवरण।"
      },
      "waste_collected_data": {
        "collection_status": "संग्रह",
        "drawer_desc": "किसी घर से एकत्र कचरा दर्ज करें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_customer": "ग्राहक",
        "section_customer_desc": "सेवा प्राप्त घर; पते का विवरण ग्राहक रिकॉर्ड से भरता है",
        "section_trip": "संगठन और यात्रा",
        "section_trip_desc": "कंपनी, परियोजना, तारीख और वह यात्रा जिसका यह संग्रह है",
        "section_waste": "एकत्र कचरा",
        "section_waste_desc": "हर कचरा प्रकार के लिए मात्रा और फ़ोटो",
        "section_waste_desc_trip": "यात्रा असाइनमेंट के कचरा प्रकारों के लिए मात्रा और फ़ोटो"
      },
      "waste_type_form": {
        "section_details": "कचरा प्रकार विवरण",
        "section_details_desc": "नाम और स्थिति",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह कचरा प्रकार जिस कंपनी और परियोजना का है"
      },
      "zone_form": {
        "drawer_desc": "नीचे दिए चरण भरें; आवश्यक फ़ील्ड * से चिह्नित हैं।",
        "section_details": "ज़ोन विवरण",
        "section_details_desc": "नाम, स्थिति और टिप्पणियाँ",
        "section_location_desc": "महाद्वीप से उस शहर तक जिसमें यह ज़ोन है",
        "section_organisation": "संगठन",
        "section_organisation_desc": "यह ज़ोन जिस कंपनी और परियोजना का है"
      }
    },
    "common": {
      "search_menus": "मेनू खोजें…",
      "admin_panel": "एडमिन पैनल",
      "sign_out": "साइन आउट",
      "workspace_tabs": {
        "label": "खुले पृष्ठ",
        "close": "टैब बंद करें",
        "close_others": "अन्य टैब बंद करें",
        "close_all": "सभी टैब बंद करें",
        "untitled": "पृष्ठ",
        "add": "जोड़ें",
        "edit": "संपादित करें",
        "report": "रिपोर्ट"
      },
      "field_required": "यह फ़ील्ड आवश्यक है।"
    }
  }
};

export default redesignHI;
