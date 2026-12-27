/* SPDX-License-Identifier: GPL-2.0-only */

'use strict';
'require dom';
'require form';
'require poll';
'require rpc';
'require uci';
'require ui';
'require view';

const callStatus = rpc.declare({
	object: 'luci.ruijie-auth', method: 'status', expect: { '': {} }
});
const callCredentialStatus = rpc.declare({
	object: 'luci.ruijie-auth', method: 'credential_status', expect: { '': {} }
});
const callApplyCredentials = rpc.declare({
	object: 'luci.ruijie-auth', method: 'apply_credentials',
	params: [ 'username', 'password' ], expect: { '': {} }
});
const callClearCredentials = rpc.declare({
	object: 'luci.ruijie-auth', method: 'clear_credentials', expect: { '': {} }
});
const callDiscover = rpc.declare({
	object: 'luci.ruijie-auth', method: 'discover', expect: { '': {} }
});
const callServices = rpc.declare({
	object: 'luci.ruijie-auth', method: 'services', expect: { '': {} }
});
const callOnce = rpc.declare({
	object: 'luci.ruijie-auth', method: 'once', expect: { '': {} }
});
const callLogout = rpc.declare({
	object: 'luci.ruijie-auth', method: 'logout_and_disable', expect: { '': {} }
});
const callRestart = rpc.declare({
	object: 'luci.ruijie-auth', method: 'restart', expect: { '': {} }
});

const DEFAULT_PROBES = [
	{ url: 'http://connectivitycheck.platform.hicloud.com/generate_204', status: '204' },
	{ url: 'http://wifi.vivo.com.cn/generate_204', status: '204' },
	{ url: 'http://captive.apple.com/hotspot-detect.html', status: '200', body_contains: 'Success' },
	{ url: 'http://www.msftconnecttest.com/connecttest.txt', status: '200', body_equals: 'Microsoft Connect Test' },
];

function messageText(code) {
	const labels = {
		already_online: '门户提示账号已有其他在线会话，已延长重试间隔等待释放或重试',
		authenticated: '认证成功，网络已经恢复',
		authenticating: '正在向当前门户提交认证',
		authentication_failed: '认证失败，程序将自动重试',
		cancelled: '操作已取消',
		captcha_required: '门户要求验证码，已延长重试间隔以防风控，可远程处理后自动恢复',
		config_valid: '配置校验通过',
		credentials_cleared: '凭据已清除，服务已停用',
		credentials_rejected: '账号或密码被门户拒绝，已延长重试间隔以防风控；在外部修正后将自动恢复',
		credentials_saved: '凭据已安全保存',
		disabled: '服务已停用',
		keepalive_failed: '门户保活请求失败，将继续通过联网探针判断状态',
		keepalive_succeeded: '门户保活请求成功',
		logged_out: '当前认证会话已注销',
		invalid_config: '配置无效，守护服务不会使用这组设置',
		login_failed: '门户拒绝了登录，已延长重试间隔，将自动重试',
		login_request_failed: '认证请求未获响应，将保持常规频率快速重试',
		logout_failed: '门户未接受注销请求',
		network_unavailable: '当前没有探针收到有效响应，将保持常规频率等待网络恢复',
		online: '联网探针已确认互联网可用',
		online_verified: '多个探针已确认互联网可用',
		portal_context_unavailable: '没有可用的门户上下文执行注销',
		portal_discovered: '已发现受支持的认证门户',
		portal_unreachable: '认证门户暂时无法连接，将保持常规频率快速重试，恢复后立即重连',
		portal_unsupported: '门户响应暂不符合受支持的 ePortal 协议（如维护页），将保持常规频率复查且未发送凭据',
		post_auth_hook_failed: '认证已成功，但刷新网络接口未完成，请查看运行日志或检查接口名称设置',
		probe_failed: '已检测到受限网络，正在等待达到连续失败阈值',
		restricted_network: '网络有响应，但尚未确认互联网可用',
		service_rejected: '所选接入服务不在门户列表中，已延长重试间隔；调整或恢复后将自动重连',
		service_restarted: '配置有效，服务已重启',
		services_cached: '正在使用最近一次发现的接入服务列表',
		services_discovered: '已从当前门户读取接入服务列表',
		services_unavailable_online: '网络已在线，认证门户不可见，暂时没有接入服务列表',
		session_unavailable: '没有可安全使用的在线会话令牌',
		state_invalid: '运行状态文件无法读取',
		state_not_found: '尚无运行状态；服务首次运行后会生成',
		stopped: '守护服务已停止',
		unsupported_password_characters: '密码包含旧式门户加密无法安全处理的字符，已延长重试间隔',
		unsupported_password_length: '密码长度超出门户加密方式支持范围，已延长重试间隔',
		verification_failed: '认证接口已返回，但联网探针尚未确认恢复，将继续快速重试',
	};
	return labels[code] || null;
}

function validationDetail(res) {
	let detail = res && res.validation && res.validation.message;
	if (!detail)
		return null;
	detail = String(detail).replace(/^configuration is invalid:\s*/i, '').trim();
	const reasons = {
		'username is required': '尚未填写账号',
		'password is required': '尚未填写密码',
		'service is required': '尚未填写或选择接入服务',
		'failure_threshold must be between 1 and 20': '“连续失败次数”必须在 1～20 之间',
		'retry_initial cannot exceed retry_max': '“门户拒绝后最长重试等待”不能小于“门户拒绝后首次重试等待”',
		'at least one connectivity probe is required': '至少要保留一个联网探针',
	};
	if (reasons[detail])
		return reasons[detail];
	if (/^probe_interval must be a positive Go duration$/i.test(detail))
		return '“联网探测间隔”格式无效';
	if (/^request_timeout must be a positive Go duration$/i.test(detail))
		return '“单次请求超时”格式无效';
	if (/^retry_initial must be a positive Go duration$/i.test(detail))
		return '“门户拒绝后首次重试等待”格式无效';
	if (/^retry_max must be a positive Go duration$/i.test(detail))
		return '“门户拒绝后最长重试等待”格式无效';
	if (/^probes\[\d+\]\.url\b/i.test(detail))
		return '自定义联网探针存在无效的 HTTP 地址';
	if (/^probes\[\d+\]\.status\b/i.test(detail))
		return '自定义联网探针存在无效的预期状态码';
	return null;
}

function errorMessage(res) {
	if (!res)
		return '后端没有返回结果';
	let code = res.code || (res.result && res.result.code);
	let translated = messageText(code);
	if (translated)
		return translated;
	let raw = res.message || (res.result && res.result.message);
	if (raw && /[\u3400-\u9fff]/.test(raw)) {
		let detail = validationDetail(res);
		return detail ? raw + '（原因：' + detail + '）' : raw;
	}
	return code ? '操作未成功（代码：' + code + '）' : '操作未成功';
}

function notifyResult(res, successText) {
	const ok = !!res && res.ok === true;
	ui.addNotification(null, E('p', {}, ok ? (successText || errorMessage(res)) : errorMessage(res)), ok ? 'info' : 'danger');
	return res;
}

function coreServices(res) {
	let data = res && res.result ? res.result.data : null;
	if (Array.isArray(data))
		return data;
	if (data && Array.isArray(data.available_services))
		return data.available_services;
	return [];
}

function stateLabel(state) {
	const labels = {
		online: '在线',
		captive_portal: '等待认证',
		authenticating: '正在认证',
		authentication_failed: '认证失败',
		degraded: '网络状态不稳定',
		invalid_config: '配置无效',
		logout_failed: '注销失败',
		network_unavailable: '网络不可用',
		offline: '已离线',
		portal_unsupported: '门户不受支持',
		refreshing: '正在刷新认证',
		restricted: '网络受限',
		interaction_required: '需要人工处理',
		stopped: '已停止',
		unknown: '暂无状态',
		ready: '就绪',
	};
	return labels[state] || state || '暂无状态';
}

function messageLabel(code) {
	return messageText(code) || (code ? '状态代码：' + code : '尚无运行记录');
}

function positiveDuration(value) {
	return /^(?:[1-9][0-9]*)(?:ms|s|m|h)$/.test(value || '') ||
		'请输入大于 0 的时长，例如 500ms、8s、2m 或 1h';
}

function durationMilliseconds(value) {
	let parsed = /^(?:([1-9][0-9]*))(ms|s|m|h)$/.exec(value || '');
	if (!parsed)
		return null;
	let factor = { ms: 1, s: 1000, m: 60000, h: 3600000 }[parsed[2]];
	return Number(parsed[1]) * factor;
}

function validProbeUrl(value) {
	try {
		let parsed = new URL(value);
		return (parsed.protocol == 'http:' && parsed.hostname && !parsed.username && !parsed.password) ||
			'必须填写不含账号信息、以 http:// 开头的完整地址';
	}
	catch (e) {
		return '必须填写以 http:// 开头的完整地址；HTTPS 无法可靠观察门户跳转';
	}
}

function renderStatus(status, credentials) {
	let core = status && status.core ? status.core : {};
	let build = status && status.build ? status.build : {};
	let color = status && status.running ? 'green' : '#c44';
	return E('div', { class: 'cbi-section' }, [
		E('h3', {}, '运行状态'),
		E('div', { class: 'table' }, [
			E('div', { class: 'tr' }, [ E('div', { class: 'td left', style: 'width:35%' }, '服务'), E('div', { class: 'td left' }, E('strong', { style: 'color:' + color }, status && status.running ? '正在运行' : '未运行')) ]),
			E('div', { class: 'tr' }, [ E('div', { class: 'td left' }, '认证状态'), E('div', { class: 'td left' }, stateLabel(core.state)) ]),
			E('div', { class: 'tr' }, [ E('div', { class: 'td left' }, '最近信息'), E('div', { class: 'td left' }, messageLabel(core.code)) ]),
			E('div', { class: 'tr' }, [ E('div', { class: 'td left' }, '凭据'), E('div', { class: 'td left' }, credentials && credentials.configured ? '已配置（页面不会读取或显示）' : '未配置') ]),
			E('div', { class: 'tr' }, [ E('div', { class: 'td left' }, '版本'), E('div', { class: 'td left' }, 'LuCI ' + (build.package_version || '未知') + '；核心 ' + (build.core_version || '未知')) ]),
		]),
	]);
}

function transientValue(option, autocomplete) {
	option.cfgvalue = function() { return ''; };
	option.write = function() {};
	option.remove = function() {};
	option.renderWidget = function(sectionId) {
		let node = form.Value.prototype.renderWidget.apply(this, arguments);
		node.setAttribute('autocomplete', autocomplete);
		node.setAttribute('autocapitalize', 'none');
		node.setAttribute('spellcheck', 'false');
		return node;
	};
}

return view.extend({
	load() {
		return Promise.all([
			uci.load('ruijie-auth'),
			L.resolveDefault(callStatus(), {}),
			L.resolveDefault(callCredentialStatus(), {}),
		]);
	},

	refreshStatus() {
		return Promise.all([
			L.resolveDefault(callStatus(), {}),
			L.resolveDefault(callCredentialStatus(), {}),
		]).then((data) => {
			if (this._statusNode)
				dom.content(this._statusNode, renderStatus(data[0], data[1]));
		});
	},

	runAction(call, successText, reloadAfterResponse) {
		return L.resolveDefault(call(), { ok: false, message: '无法连接系统后端' })
			.then((res) => notifyResult(res, successText))
			.then((res) => this.refreshStatus().then(() => res))
			.then((res) => {
				if (reloadAfterResponse)
					window.location.reload();
				return res;
			});
	},

	confirmAction(title, message, call, successText, reloadAfterResponse) {
		ui.showModal(title, [
			E('p', {}, message),
			E('div', { class: 'right' }, [
				E('button', { class: 'btn', click: ui.hideModal }, '取消'),
				' ',
				E('button', {
					class: 'btn cbi-button cbi-button-positive important',
					click: () => {
						ui.hideModal();
						return this.runAction(call, successText, reloadAfterResponse);
					},
				}, '确认'),
			]),
		]);
	},

	confirmRestoreProbes() {
		ui.showModal('恢复默认联网探针', [
			E('p', {}, '当前自定义探针会被四个内置默认探针替换。页面上其他非敏感设置也会一起保存应用；账号和密码输入框不会被此按钮保存。'),
			E('div', { class: 'right' }, [
				E('button', { class: 'btn', click: ui.hideModal }, '取消'),
				' ',
				E('button', {
					class: 'btn cbi-button cbi-button-positive important',
					click: () => {
						let issue = this.configurationIssue(true);
						if (issue) {
							ui.hideModal();
							ui.addNotification(null, E('p', {}, issue), 'danger');
							return Promise.resolve(false);
						}
						ui.hideModal();
						return this._map.save()
							.then(() => {
								for (let section of uci.sections('ruijie-auth', 'probe'))
									uci.remove('ruijie-auth', section['.name']);
								for (let probe of DEFAULT_PROBES) {
									let sectionId = uci.add('ruijie-auth', 'probe');
									for (let key in probe)
										uci.set('ruijie-auth', sectionId, key, probe[key]);
								}
								return uci.save();
							})
							.then(() => uci.apply(10))
							.then(() => callRestart())
							.then((res) => {
								notifyResult(res, '默认探针已恢复');
								if (res && res.ok)
									window.location.reload();
							})
							.catch(() => ui.addNotification(null, E('p', {}, '无法保存并应用默认探针，原设置未被确认更改'), 'danger'));
					},
				}, '确认恢复'),
			]),
		]);
	},

	renderActions() {
		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, '立即操作'),
			E('p', {}, '“检查网络”和“发现接入服务”是只读操作。连续守护运行时无需另行执行一次认证。'),
			E('div', { class: 'control-group' }, [
				E('button', { class: 'btn cbi-button', click: () => this.runAction(callDiscover) }, '检查网络'),
				' ',
				E('button', { class: 'btn cbi-button', click: () => this.runAction(callServices, '接入服务信息已刷新，请重新打开本页查看下拉选项').then((res) => { if (res && res.ok) window.location.reload(); }) }, '发现接入服务'),
				' ',
				E('button', { class: 'btn cbi-button cbi-button-action', click: () => this.runAction(callOnce) }, '认证一次'),
				' ',
				E('button', { class: 'btn cbi-button', click: () => this.runAction(callRestart) }, '重启服务'),
				' ',
				E('button', { class: 'btn cbi-button cbi-button-negative important', click: () => this.confirmAction('注销并停用', '服务将被停用，当前认证会话将被注销，之后不会自动重新登录。操作成功后页面会重新载入，尚未保存的普通设置会被丢弃。', callLogout, null, true) }, '注销并停用'),
			]),
		]);
	},

	render(data) {
		let m = new form.Map('ruijie-auth', '锐捷自动认证',
			'只需填写账号、密码和接入服务（渠道），启用后点击页面底部“保存并应用”即可长期维持在线。账号密码不会写入 UCI，也不会在重新打开页面时显示。若路由器启用了代理、透明代理或 VPN，请把本插件的探针地址和认证门户设置为直连，或加入代理绕过列表，避免认证流量被代理接管。');
		this._map = m;
		if (this._showAdvanced == null)
			this._showAdvanced = false;

		let s = m.section(form.NamedSection, 'main', 'ruijie_auth', '常用设置');
		s.anonymous = true;

		let o = s.option(form.Flag, 'enabled', '启用自动认证',
			'首次安装默认关闭。只有配置和凭据校验通过后，服务才会启动并设置为开机运行。');
		o.default = o.disabled;
		o.rmempty = false;
		this._enabledOption = o;
		this._credentialsConfigured = !!(data[2] && data[2].configured);

		o = s.option(form.Value, '_username', '账号',
			'页面不会读取已有账号。留空表示保持已有凭据；更新时账号和密码必须同时重新填写。');
		o.rmempty = true;
		o.placeholder = data[2] && data[2].configured ? '已配置；留空不修改' : '请输入账号';
		transientValue(o, 'off');
		this._usernameOption = o;

		o = s.option(form.Value, '_password', '密码',
			'只会提交给路由器本机后端并保存为 0600 文件。浏览器仍可能自行询问是否保存密码。');
		o.password = true;
		o.rmempty = true;
		o.placeholder = data[2] && data[2].configured ? '已配置；留空不修改' : '请输入密码';
		transientValue(o, 'new-password');
		this._passwordOption = o;

		o = s.option(form.Value, 'service', '接入服务（渠道）',
			'填写或选择当前认证门户提供的接入服务名称。可先点击上方“发现接入服务”刷新下拉列表，也可直接手工填写门户原文。');
		o.rmempty = false;
		for (let service of coreServices({ result: data[1] && data[1].core }))
			o.value(service.name, service.display_name || service.name);
		this._serviceOption = o;

		let netHint = (data[1] && data[1].network) ? data[1].network : {};
		let detectedIface = netHint.detected_interface || '';
		let candidateIfaces = Array.isArray(netHint.candidate_interfaces) ? netHint.candidate_interfaces : [];

		o = s.option(form.Flag, 'post_auth_refresh', '认证后刷新 IPv6 接口',
			'当路由器因持久未认证导致上游 IPv6 退避或回退无状态时，认证刚成功后自动刷新目标接口（通过 ifup 或向 odhcp6c 发送 SIGUSR2 立即重发 SOLICIT 与 RS）。正常在线期间不会重复触发。');
		o.default = o.enabled;
		o.rmempty = false;
		this._postAuthRefreshOption = o;

		o = s.option(form.Value, 'refresh_interface', '刷新的网络接口',
			'推荐保持“自动识别”，自动匹配主 WAN 关联的 IPv6 接口（如 wan6 或动态子接口 wan_6）；也可选择或手动填写逻辑接口名。请勿填写承载当前认证会话的主 IPv4 wan 接口。');
		o.depends('post_auth_refresh', '1');
		o.retain = true;
		o.default = 'auto';
		o.rmempty = false;
		o.placeholder = 'auto 或接口名（如 wan6）';
		o.value('auto', detectedIface
			? '自动识别（当前识别：' + detectedIface + '）'
			: '自动识别（优先匹配 IPv6 接口，默认常用 wan6）');
		o.value('wan6', 'wan6（OpenWrt 默认常用 IPv6 接口）');
		for (let iface of candidateIfaces) {
			if (iface && iface !== 'auto' && iface !== 'wan6')
				o.value(iface, iface);
		}
		o.validate = function(sectionId, value) {
			let text = String(value || '').trim();
			if (!text)
				return '请选择“自动识别”或填写要刷新的逻辑接口名称';
			if (text === 'auto')
				return true;
			return /^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,14}$/.test(text) ||
				'接口名称格式无效（仅允许字母、数字、下划线、点或连字符，长度 1～15 个字符，且不能以连字符开头）';
		};
		this._refreshInterfaceOption = o;

		o = s.option(form.Button, '_clear_credentials', '清除凭据',
			'会同时停用守护服务，避免无凭据时反复尝试。');
		o.inputtitle = '清除账号和密码';
		o.inputstyle = 'remove';
		o.onclick = () => this.confirmAction('清除认证凭据', '账号和密码将从路由器中删除，服务也会停用。此操作无法撤销；成功后页面会重新载入，尚未保存的普通设置会被丢弃。', callClearCredentials, null, true);

		o = s.option(form.Flag, '_show_advanced', '显示高级设置',
			'普通用户保持关闭即可，默认参数已针对长期稳健在线和防风控调优。');
		o.default = o.disabled;
		let viewInstance = this;
		o.cfgvalue = function() { return viewInstance._showAdvanced ? '1' : '0'; };
		o.onchange = function(ev, sectionId, value) { viewInstance._showAdvanced = value == '1'; };
		o.write = function() {};
		o.remove = function() {};

		function advanced(option) {
			option.depends('_show_advanced', '1');
			option.retain = true;
			return option;
		}

		o = advanced(s.option(form.Value, 'probe_interval', '联网探测间隔',
			'每隔多久检查一次互联网及在链路故障时快速重试，默认 5s。在线期间不会向认证服务器发请求。'));
		o.default = '5s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };

		o = advanced(s.option(form.Value, 'failure_threshold', '连续失败次数',
			'连续多少轮发现认证门户后才提交重登，范围 1～20，默认 1（发现门户即刻重登）。'));
		o.datatype = 'range(1,20)';
		o.default = '1';
		o.rmempty = false;

		o = advanced(s.option(form.Value, 'request_timeout', '单次请求超时',
			'门户或探针请求最多等待多久，默认 5s。'));
		o.default = '5s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };

		o = advanced(s.option(form.Value, 'retry_initial', '门户拒绝后首次重试等待',
			'账号密码、接入服务或验证码被服务器拒绝时的首次冷却间隔，默认 1m。链路不可达或维护页不进入此冷却。'));
		o.default = '1m';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };
		this._retryInitialOption = o;

		o = advanced(s.option(form.Value, 'retry_max', '门户拒绝后最长重试等待',
			'服务器持续拒绝时指数退避等待的上限，必须不小于首次重试等待，默认 3m。'));
		o.default = '3m';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };
		this._retryMaxOption = o;

		let sv = s.option(form.SectionValue, '_probes', form.GridSection, 'probe', '自定义联网探针',
			'程序并行检查这些纯 HTTP 地址，用状态码和可选正文判断是否真正联网，并观察认证门户跳转。至少保留一个可靠探针；错误设置可能导致误判掉线。');
		sv.depends('_show_advanced', '1');
		sv.retain = true;
		let ps = sv.subsection;
		ps.anonymous = true;
		ps.addremove = true;
		ps.sortable = true;
		ps.nodescriptions = true;

		let po = ps.option(form.Value, 'url', 'HTTP 地址');
		po.placeholder = 'http://example.com/probe';
		po.rmempty = false;
		po.validate = function(sectionId, value) { return validProbeUrl(value); };
		po.editable = true;

		po = ps.option(form.Value, 'status', '预期状态码');
		po.datatype = 'range(100,599)';
		po.default = '204';
		po.rmempty = false;
		po.editable = true;

		po = ps.option(form.Value, 'body_equals', '正文完全等于');
		po.rmempty = true;
		po.modalonly = true;

		po = ps.option(form.Value, 'body_contains', '正文包含');
		po.rmempty = true;
		po.modalonly = true;

		o = advanced(s.option(form.Button, '_restore_default_probes', '恢复默认探针',
			'删除了默认探针或网络判断异常时，可一键恢复软件内置的四个探针。恢复会立即保存并应用。'));
		o.inputtitle = '恢复四个默认探针';
		o.inputstyle = 'apply';
		o.onclick = () => this.confirmRestoreProbes();

		this._statusNode = E('div', {}, renderStatus(data[1], data[2]));
		poll.add(() => this.refreshStatus(), 10);

		return m.render().then((mapNode) => E('div', {}, [
			this._statusNode,
			this.renderActions(),
			mapNode,
		]));
	},

	credentialValues() {
		return {
			username: this._usernameOption.formvalue('main') || '',
			password: this._passwordOption.formvalue('main') || '',
		};
	},

	effectiveValue(option, key, fallback) {
		let value = (option && typeof option.isActive == 'function' && option.isActive('main'))
			? option.formvalue('main')
			: null;
		if (value == null || value === '')
			value = uci.get('ruijie-auth', 'main', key);
		return (value == null || value === '') ? fallback : value;
	},

	configurationIssue(ignoreProbeCount, hasNewCredentials) {
		let enabled = this._enabledOption.formvalue('main') == '1';
		if (enabled && !this._credentialsConfigured && !hasNewCredentials)
			return '启用自动认证前必须同时填写账号和密码';

		let service = String((this._serviceOption && this._serviceOption.formvalue('main')) || '').trim();
		if (enabled && !service)
			return '启用自动认证前必须填写或选择接入服务';

		let retryInitial = durationMilliseconds(this.effectiveValue(this._retryInitialOption, 'retry_initial', '1m'));
		let retryMax = durationMilliseconds(this.effectiveValue(this._retryMaxOption, 'retry_max', '3m'));
		if (retryInitial != null && retryMax != null && retryInitial > retryMax)
			return '“门户拒绝后最长重试等待”不能小于“门户拒绝后首次重试等待”';

		let postRefresh = this.effectiveValue(this._postAuthRefreshOption, 'post_auth_refresh', '1') == '1';
		let refreshIface = String(this.effectiveValue(this._refreshInterfaceOption, 'refresh_interface', 'auto') || '').trim();
		if (postRefresh && refreshIface !== 'auto' && !/^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,14}$/.test(refreshIface))
			return '“刷新的网络接口”名称格式无效';

		if (!ignoreProbeCount && uci.sections('ruijie-auth', 'probe').length < 1)
			return '至少要保留一个联网探针；如果不确定，请先点击“恢复四个默认探针”';
		return null;
	},

	validateSave() {
		let credentials = this.credentialValues();
		if (!!credentials.username !== !!credentials.password) {
			ui.addNotification(null, E('p', {}, '更新凭据时，账号和密码必须同时填写；两项都留空表示不修改。'), 'danger');
			return null;
		}
		let issue = this.configurationIssue(false, !!credentials.username);
		if (issue) {
			ui.addNotification(null, E('p', {}, issue), 'danger');
			return null;
		}
		return credentials;
	},

	handleSave(ev) {
		let credentials = this.validateSave();
		if (!credentials)
			return Promise.resolve(false);

		return this._map.save().then(() => {
			if (credentials.username)
				ui.addNotification(null, E('p', {}, '普通设置已暂存；账号和密码仍需点击“保存并应用”才会提交。'), 'warning');
		}).catch(() => {
			ui.addNotification(null, E('p', {}, '普通设置暂存失败，请检查页面提示后重试'), 'danger');
			return false;
		});
	},

	handleSaveApply(ev, mode) {
		let credentials = this.validateSave();
		if (!credentials)
			return Promise.resolve(false);

		return this._map.save().then(() => {
			// 让 LuCI 原生弹窗负责提交和确认 UCI。凭据事务必须等
			// uci-applied 事件发出后再执行，此时后端读取到的是新配置。
			let token = {};
			this._pendingApply = token;
			let onApplied = () => {
				if (this._pendingApply !== token)
					return;
				this._pendingApply = null;
				let operation = credentials.username
					? callApplyCredentials(credentials.username, credentials.password)
					: callRestart();
				operation.then((res) => {
					notifyResult(res, credentials.username ? '设置和凭据已保存并应用' : '设置已保存并应用');
					if (res && res.ok && credentials.username) {
						this._credentialsConfigured = true;
						this._usernameOption.getUIElement('main').setValue('');
						this._passwordOption.getUIElement('main').setValue('');
					}
					if (!res || !res.ok)
						this.refreshStatus();
				}).catch(() => {
					ui.addNotification(null, E('p', {}, '设置已提交，但后端服务操作失败，请检查运行状态'), 'danger');
				});
			};
			document.addEventListener('uci-applied', onApplied, { once: true });
			// 用户取消原生连接性确认时不会发出 uci-applied，避免遗留监听器。
			window.setTimeout(() => {
				if (this._pendingApply === token) {
					this._pendingApply = null;
					document.removeEventListener('uci-applied', onApplied);
				}
			}, 120000);
			ui.changes.apply(mode == '0');
			return true;
		}).catch(() => {
			ui.addNotification(null, E('p', {}, '无法暂存设置，请检查页面提示后重试'), 'danger');
			return false;
		});
	},
});
