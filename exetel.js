function exetel_getConfig() {
	var cfg = new Object();
	cfg.url = "https://www.exetel.com.au/members/usagemeter_xml.php?{USERNAME},{PASSWORD}";
	cfg.requestType = "GET";
	cfg.requestParams = null;
	return cfg;
}
/*
 * get topup limits for netspace plans
 * @param name limit name
 * @param limits array of xml LIMIT nodes with BLOCK child nodes
 */
function exetel_getBlockLimits(name, limits) {
	var limit = 0;

	for(var i = 0; i < limits.length; i++) {
		if(limits[i].getAttribute("NAME") == name) {
			var blocks = limits[i].getElementsByTagName("BLOCK");
			if(blocks) {
				for(var b = 0; b < blocks.length; b++) {
					limit += parseInt(blocks[b].getAttribute("MEGABYTES"));
				}
			}
		}
	}
	return limit;
}

/*
 * calculate days left until quota is reset
 * the xml doesn't define when the end of billing cycle is, 
 * allegedly, it's the end of the month
 */
function _getDaysLeft(xml) {
	var today = new Date();
	var endDate = new Date(today.getFullYear(), today.getMonth() + 1, 1);
	return Math.ceil((endDate.getTime() - today.getTime())/(1000*60*60*24));
}

/*
 * nestpace isp
 * @param xml root xml document with USAGE as the first node
 */
function exetel_parseXML(text) { 
	var xml = (new DOMParser()).parseFromString(text, "text/xml");
	var results = new Array();
	var daysLeft = _getDaysLeft(xml);
	if (daysLeft == null) {
		return mkError('invalid XML');
	}

	var planDetails = xml.evaluate('/Response/PlanDetails', xml, null, XPathResult.ANY_TYPE, null);
	var qResults = planDetails.iterateNext();

	var usageDetails = xml.evaluate('/Response/CurrentMonthUsage', xml, null, XPathResult.ANY_TYPE, null);
	var qUsageResults = usageDetails.iterateNext();
	
	var results = new Array();
	for(var i = 0; qResults; qResults = planDetails.iterateNext(), qUsageResults = usageDetails.iterateNext(), i += 2){ 
		//exetel has a plan name and then peak + offpeak for each name
		var mainName = qResults.getElementsByTagName("PlanName")[0].childNodes[0].nodeValue;
		//some plans (eg OCV200) have no offpeak allocation, so check whether
		//the xml defines an offpeak limit. If it doesn't, all usage is counted
		//against the single flat limit day and night
		var offpeakLimit = '';
		var offpeakLimitNodes = qResults.getElementsByTagName("OffpeakTimeDownloadInMB");
		if(offpeakLimitNodes[0] && offpeakLimitNodes[0].childNodes[0]) {
			offpeakLimit = offpeakLimitNodes[0].childNodes[0].nodeValue;
		}
		if(offpeakLimit == '') {
			//no offpeak allocation: a single flat limit is used day and night
			results[i] = new Object();
			results[i]['name'] = mainName;
			results[i]['limit'] = parseInt(qResults.getElementsByTagName("PeakTimeDownloadInMB")[0].childNodes[0].nodeValue);
			results[i]['usagemb'] = parseInt(qUsageResults.getElementsByTagName("PeakDownload")[0].childNodes[0].nodeValue)
				+ parseInt(qUsageResults.getElementsByTagName("OffpeakDownload")[0].childNodes[0].nodeValue);
			results[i]['daysleft'] = daysLeft;
			results[i]['custom'] = false;
		} else {
			//peak
			results[i] = new Object();
			results[i]['name'] = mainName + '- peak';
			results[i]['limit'] = parseInt(qResults.getElementsByTagName("PeakTimeDownloadInMB")[0].childNodes[0].nodeValue);
			results[i]['usagemb'] = parseInt(qUsageResults.getElementsByTagName("PeakDownload")[0].childNodes[0].nodeValue);
			results[i]['daysleft'] = daysLeft;
			results[i]['custom'] = false;

			//offpeak
			results[i + 1] = new Object();
			results[i + 1]['name'] = mainName + '- offpeak';
			results[i + 1]['limit'] = parseInt(offpeakLimit);
			results[i + 1]['usagemb'] = parseInt(qUsageResults.getElementsByTagName("OffpeakDownload")[0].childNodes[0].nodeValue);
			results[i + 1]['daysleft'] = daysLeft;
			results[i + 1]['custom'] = false;
		}
	}

	return results;
}
