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
const callRefresh = rpc.declare({
	object: 'luci.ruijie-auth', method: 'refresh', expect: { '': {} }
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
		already_online: '网络已经在线，无需重复认证',
		authenticated: '认证成功，网络已经恢复',
		authenticating: '正在向当前门户提交认证',
		authentication_failed: '认证失败，程序会按策略决定是否重试',
		cancelled: '操作已取消',
		captcha_required: '门户要求验证码，需要人工处理',
		config_valid: '配置校验通过',
		credentials_cleared: '凭据已清除，服务已停用',
		credentials_rejected: '账号、密码或接入服务被门户拒绝',
		credentials_saved: '凭据已安全保存',
		disabled: '服务已停用',
		encryption_unavailable: '门户要求的密码加密方式当前不可用',
		keepalive_failed: '门户保活请求失败，将继续通过联网探针判断状态',
		keepalive_succeeded: '门户保活请求成功',
		kick_failed: '无法安全关闭门户返回的其他在线会话',
		kick_unsupported: '门户未提供可安全使用的踢下线令牌',
		logged_out: '当前认证会话已注销',
		logged_out_for_refresh: '已注销旧会话，正在准备重新认证',
		invalid_config: '配置无效，守护服务不会使用这组设置',
		login_failed: '门户拒绝了登录，但没有返回可进一步分类的原因',
		login_request_failed: '认证请求失败，将按策略重试',
		logout_failed: '门户未接受注销请求',
		network_unavailable: '当前没有探针收到有效响应，请检查线路或上级网络',
		online: '联网探针已确认互联网可用',
		online_verified: '多个探针已确认互联网可用',
		portal_context_unavailable: '没有可用的门户上下文执行注销',
		portal_discovered: '已发现受支持的认证门户',
		portal_not_rediscovered: '注销后暂未重新发现认证门户',
		portal_unreachable: '认证门户暂时无法连接，将按退避策略自动重试',
		portal_unsupported: '门户响应暂不符合受支持的 ePortal 协议，将低频复查且未发送凭据',
		portal_untrusted: '门户主机不在可信列表中，已拒绝发送凭据',
		probe_failed: '已检测到受限网络，正在等待达到连续失败阈值',
		refresh_context_unavailable: '当前缺少安全刷新所需的门户信息，旧会话未被中断',
		refresh_session_unavailable: '无法安全恢复当前会话令牌，旧会话未被中断',
		restricted_network: '网络有响应，但尚未确认互联网可用',
		scheduled_refresh_skipped_unverified_credentials: '当前凭据尚未由本进程验证，已安全跳过计划刷新',
		service_rejected: '所选接入服务不在门户本次返回的列表中',
		service_restarted: '配置有效，服务已重启',
		services_cached: '正在使用最近一次发现的接入服务列表',
		services_discovered: '已从当前门户读取接入服务列表',
		services_unavailable_online: '网络已在线，认证门户不可见，暂时没有接入服务列表',
		session_unavailable: '没有可安全使用的在线会话令牌',
		state_invalid: '运行状态文件无法读取',
		state_not_found: '尚无运行状态；服务首次运行后会生成',
		stopped: '守护服务已停止',
		unsupported_password_characters: '密码包含旧式门户加密无法安全处理的字符',
		unsupported_password_length: '密码长度超出门户加密方式支持范围',
		verification_failed: '认证接口已返回，但联网探针尚未确认恢复',
	};
	return labels[code] || null;
}

function errorMessage(res) {
	if (!res)
		return '后端没有返回结果';
	let code = res.code || (res.result && res.result.code);
	let translated = messageText(code);
	if (translated)
		return translated;
	let raw = res.message || (res.result && res.result.message);
	if (raw && /[\u3400-\u9fff]/.test(raw))
		return raw;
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

function validPortalHint(value) {
	if (!value)
		return true;
	try {
		let parsed = new URL(value);
		return ((parsed.protocol == 'http:' || parsed.protocol == 'https:') && parsed.hostname &&
			!parsed.username && !parsed.password && !parsed.search && !parsed.hash) ||
			'只能填写不带账号、问号参数或井号片段的 HTTP/HTTPS 基础地址';
	}
	catch (e) {
		return '请填写完整的 HTTP/HTTPS 基础地址，例如 http://192.0.2.1';
	}
}

function validTrustedHost(value) {
	if (!value)
		return true;
	if (/\s|[\/@?#]/.test(value) || value.indexOf('://') >= 0)
		return '只填写主机名、IP 或 host:port，不写协议、路径和问号参数';
	try {
		let parsed = new URL('http://' + value);
		return (parsed.hostname && parsed.pathname == '/' && !parsed.search && !parsed.hash) ||
			'只填写主机名、IP 或 host:port';
	}
	catch (e) {
		return '只填写有效的主机名、IP 或 host:port';
	}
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
			E('p', {}, '“检查网络”和“发现接入服务”是只读操作。守护服务运行时无需另行执行一次认证。'),
			E('div', { class: 'control-group' }, [
				E('button', { class: 'btn cbi-button', click: () => this.runAction(callDiscover) }, '检查网络'),
				' ',
				E('button', { class: 'btn cbi-button', click: () => this.runAction(callServices, '接入服务信息已刷新，请重新打开本页查看下拉选项').then((res) => { if (res && res.ok) window.location.reload(); }) }, '发现接入服务'),
				' ',
				E('button', { class: 'btn cbi-button cbi-button-action', click: () => this.runAction(callOnce) }, '认证一次'),
				' ',
				E('button', { class: 'btn cbi-button cbi-button-action', click: () => this.confirmAction('主动刷新认证', '此操作会先注销再重新认证，网络会短暂中断。即使刷新失败，已启用的守护服务也会重新启动并继续恢复。', callRefresh) }, '主动刷新'),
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
			return option;
		}

		o = advanced(s.option(form.ListValue, 'password_mode', '密码传输方式',
			'普通用户保持“自动”即可。程序会读取门户当前能力，优先使用门户要求的方式。'));
		o.value('auto', '自动（推荐）');
		o.value('encrypted', '仅允许加密传输');
		o.value('plaintext', '允许明文传输（兼容旧门户）');
		o.default = 'auto';
		o.rmempty = false;

		o = advanced(s.option(form.ListValue, 'mode', '保持在线方式'));
		o.value('guard', '连续守护（推荐）');
		o.value('scheduled', '只在指定时间主动刷新');
		o.value('guard_and_scheduled', '连续守护，并在指定时间刷新');
		o.default = 'guard';
		o.rmempty = false;
		o.description = '连续守护会在多次探测失败后自动重登；计划刷新会在指定时间主动注销并重登，期间会短暂断网。';
		this._modeOption = o;

		o = s.option(form.DynamicList, 'refresh_at', '计划刷新时间',
			'每行一个 24 小时时间，例如 04:15。仅计划模式需要。');
		o.placeholder = '04:15';
		o.validate = function(sectionId, value) {
			if (!value)
				return true;
			let values = Array.isArray(value) ? value : [ value ];
			return values.every((v) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v)) || '时间必须使用 HH:MM，例如 04:15';
		};
		o.depends({ _show_advanced: '1', mode: 'scheduled' });
		o.depends({ _show_advanced: '1', mode: 'guard_and_scheduled' });
		this._refreshAtOption = o;

		o = advanced(s.option(form.Value, 'probe_interval', '联网探测间隔',
			'每隔多久检查一次互联网，默认 30s。支持 ms、s、m、h，例如 30s、2m。'));
		o.default = '30s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };

		o = advanced(s.option(form.Value, 'failure_threshold', '连续失败次数',
			'达到该次数后才认为掉线，避免一次探测波动触发重登。范围 1～20，默认 2。'));
		o.datatype = 'range(1,20)';
		o.default = '2';
		o.rmempty = false;

		o = advanced(s.option(form.Value, 'request_timeout', '单次请求超时',
			'门户或探针请求最多等待多久，默认 8s。'));
		o.default = '8s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };

		o = advanced(s.option(form.Value, 'retry_initial', '首次重试等待',
			'认证失败后第一次重试前等待多久，默认 5s。'));
		o.default = '5s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };
		this._retryInitialOption = o;

		o = advanced(s.option(form.Value, 'retry_max', '最长重试等待',
			'连续失败时退避等待的上限，必须不小于首次重试等待，默认 5m。'));
		o.default = '5m';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };
		this._retryMaxOption = o;

		o = advanced(s.option(form.Value, 'refresh_delay', '注销后等待',
			'主动刷新注销后，等待门户重新出现的时间，默认 3s。'));
		o.default = '3s';
		o.rmempty = false;
		o.validate = function(sectionId, value) { return positiveDuration(value); };

		o = advanced(s.option(form.Value, 'portal_hint', '门户地址提示',
			'通常留空自动发现。只有已经确认门户地址时才填写基础地址，例如 http://192.0.2.1；不要粘贴带问号参数的完整登录地址。'));
		o.placeholder = 'http://192.0.2.1';
		o.rmempty = true;
		o.validate = function(sectionId, value) { return validPortalHint(value); };

		o = advanced(s.option(form.DynamicList, 'trusted_portal_hosts', '可信门户主机',
			'设置后，凭据只会发送到这些主机。每行填写主机名、IP 或 host:port，不写协议和路径；留空表示依靠协议指纹校验。'));
		o.placeholder = '192.0.2.1';
		o.validate = function(sectionId, value) {
			if (!value)
				return true;
			let values = Array.isArray(value) ? value : [ value ];
			for (let host of values) {
				let valid = validTrustedHost(host);
				if (valid !== true)
					return valid;
			}
			return true;
		};

		o = advanced(s.option(form.Flag, 'kick_other_sessions', '允许踢下其他在线设备',
			'默认关闭。只有门户明确返回安全注销令牌时核心才会尝试，可能影响同账号的其他设备。'));
		o.default = o.disabled;
		o.rmempty = false;

		o = advanced(s.option(form.Flag, 'allow_unverified_scheduled_refresh', '允许未验证凭据时计划刷新',
			'高风险选项。开启后，即使本进程尚未用当前凭据成功认证，也允许到点先注销现有会话。普通用户不要开启。'));
		o.default = o.disabled;
		o.rmempty = false;

		let sv = s.option(form.SectionValue, '_probes', form.GridSection, 'probe', '自定义联网探针',
			'程序并行检查这些纯 HTTP 地址，用状态码和可选正文判断是否真正联网，并观察认证门户跳转。至少保留一个可靠探针；错误设置可能导致误判掉线。');
		sv.depends('_show_advanced', '1');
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
		let value = option ? option.formvalue('main') : null;
		if (value == null)
			value = uci.get('ruijie-auth', 'main', key);
		return value == null ? fallback : value;
	},

	configurationIssue(ignoreProbeCount, hasNewCredentials) {
		let enabled = this._enabledOption.formvalue('main') == '1';
		if (enabled && !this._credentialsConfigured && !hasNewCredentials)
			return '启用自动认证前必须同时填写账号和密码';
		let mode = this.effectiveValue(this._modeOption, 'mode', 'guard') || 'guard';
		let refreshAt = this.effectiveValue(this._refreshAtOption, 'refresh_at', []);
		let refreshValues = Array.isArray(refreshAt) ? refreshAt.filter((value) => !!value) : (refreshAt ? [ refreshAt ] : []);
		if ((mode == 'scheduled' || mode == 'guard_and_scheduled') && !refreshValues.length)
			return '选择了计划刷新模式后，至少要填写一个计划刷新时间';

		let retryInitial = durationMilliseconds(this.effectiveValue(this._retryInitialOption, 'retry_initial', '5s'));
		let retryMax = durationMilliseconds(this.effectiveValue(this._retryMaxOption, 'retry_max', '5m'));
		if (retryInitial != null && retryMax != null && retryInitial > retryMax)
			return '“最长重试等待”不能小于“首次重试等待”';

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
