/* SPDX-License-Identifier: GPL-2.0-only */

'use strict';
'require dom';
'require poll';
'require rpc';
'require view';

const callLogs = rpc.declare({
	object: 'luci.ruijie-auth',
	method: 'logs',
	expect: { '': {} }
});

const EVENT_LABELS = {
	already_online: '网络已经在线',
	authenticated: '认证成功，网络已恢复',
	authenticating: '正在提交认证',
	authentication_failed: '认证失败，将按策略重试',
	captcha_required: '门户要求验证码，需要人工处理',
	config_valid: '配置校验通过',
	credentials_rejected: '账号、密码或接入服务被门户拒绝',
	encryption_unavailable: '门户要求的加密方式不可用',
	keepalive_failed: '门户保活失败，将继续检查网络',
	keepalive_succeeded: '门户保活成功',
	logged_out: '当前认证会话已注销',
	logged_out_for_refresh: '旧会话已注销，准备重新认证',
	login_failed: '门户拒绝了登录',
	login_request_failed: '认证请求失败，将按策略重试',
	network_unavailable: '网络不可达，未发起认证',
	online: '联网探针确认网络在线',
	online_verified: '已确认认证会话在线',
	portal_discovered: '发现受支持的认证门户',
	portal_not_rediscovered: '注销后暂未重新发现认证门户',
	portal_unreachable: '认证门户暂时无法连接，将按退避策略自动重试',
	portal_unsupported: '门户响应暂不符合受支持的 ePortal 协议，将低频复查且未发送凭据',
	portal_untrusted: '门户主机不在可信列表中',
	probe_failed: '探测失败，等待达到连续失败次数',
	refresh_context_unavailable: '缺少安全刷新所需的门户信息',
	refresh_session_unavailable: '无法恢复当前会话令牌',
	restricted_network: '网络受限，尚未确认互联网可用',
	scheduled_refresh_skipped_unverified_credentials: '凭据尚未验证，已跳过计划刷新',
	service_rejected: '所选接入服务不在门户列表中',
	service_restarted: '配置有效，服务已重启',
	services_cached: '使用最近发现的接入服务列表',
	services_discovered: '已读取当前接入服务列表',
	stopped: '守护服务已停止',
	verification_failed: '认证接口已返回，但网络恢复尚未确认',
};

function parseLogLine(line) {
	let match = /^(\w{3}\s+\w{3}\s+\d{1,2}\s+\d\d:\d\d:\d\d(?:\s+\d{4})?)\s+\S+\.(\w+)\s+\S+(?:\[\d+\])?:\s*(.*)$/.exec(line || '');
	let timestamp = match ? match[1] : '';
	let level = match ? match[2] : '';
	let payload = match ? match[3] : String(line || '').trim();
	let event = null;

	if (payload.charAt(0) == '{') {
		try {
			event = JSON.parse(payload);
		}
		catch (e) {}
	}

	if (event && typeof event == 'object') {
		let message = EVENT_LABELS[event.code] || event.message || event.code || '未知事件';
		return { timestamp, level, message: message.replace(/\s+/g, ' ').trim() };
	}

	return { timestamp, level, message: payload.replace(/\s+/g, ' ').trim() };
}

function colorFor(line) {
	if (/error|failed|invalid|失败|错误/i.test(line))
		return '#c44';
	if (/warn|retry|restricted|unavailable|重试|受限/i.test(line))
		return '#b58900';
	if (/authenticated|online|success|成功|在线/i.test(line))
		return 'green';
	return 'inherit';
}

return view.extend({
	load() {
		return L.resolveDefault(callLogs(), { ok: false, code: 'logs_rpc_failed', message: '无法连接日志后端', lines: [] });
	},

	renderLines(res) {
		if (!res || res.ok !== true)
			return E('p', { style: 'color:#c44' }, (res && /[\u3400-\u9fff]/.test(res.message || ''))
				? res.message
				: '无法读取运行日志，请检查 rpcd 权限、logread 和系统日志服务');
		let lines = res && Array.isArray(res.lines) ? res.lines : [];
		if (!lines.length)
			return E('p', {}, '暂无锐捷自动认证日志。服务首次运行后，这里会显示最近 200 条相关记录。');
		return E('div', { style: 'font-family:monospace; overflow-wrap:anywhere' },
			lines.map((line) => {
				let entry = parseLogLine(line);
				return E('div', { style: 'display:grid; grid-template-columns:max-content max-content minmax(0,1fr); gap:0.7em; padding:0.35em 0; border-bottom:1px solid #ddd; color:' + colorFor(entry.message) }, [
					E('span', { style: 'white-space:nowrap; color:#666' }, entry.timestamp || '时间未知'),
					E('span', { style: 'white-space:nowrap; color:#666' }, entry.level || 'info'),
					E('span', {}, entry.message || '（空日志）'),
				]);
			}));
	},

	refresh() {
		if (this._paused)
			return Promise.resolve();
		return L.resolveDefault(callLogs(), { ok: false, code: 'logs_rpc_failed', message: '无法连接日志后端', lines: [] }).then((res) => {
			if (this._logNode)
				dom.content(this._logNode, this.renderLines(res));
		});
	},

	render(data) {
		this._paused = false;
		this._logNode = E('div', { class: 'cbi-section' }, this.renderLines(data));
		let pauseButton = E('button', {
			class: 'btn cbi-button',
			click: (ev) => {
				this._paused = !this._paused;
				ev.currentTarget.textContent = this._paused ? '继续自动刷新' : '暂停自动刷新';
			},
		}, '暂停自动刷新');
		let refreshButton = E('button', {
			class: 'btn cbi-button',
			click: () => {
				let paused = this._paused;
				this._paused = false;
				return this.refresh().then(() => { this._paused = paused; });
			},
		}, '立即刷新');

		poll.add(() => this.refresh(), 5);
		return E('div', {}, [
			E('h2', {}, '锐捷自动认证运行日志'),
			E('p', {}, '仅显示固定服务最近 200 条日志，每 5 秒刷新。时间按路由器系统日志的本地时间显示，日志已按时间、级别和事件重新排版；后端会再次隐藏账号、密码和会话令牌。'),
			E('div', { class: 'control-group' }, [ pauseButton, ' ', refreshButton ]),
			this._logNode,
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null,
});
