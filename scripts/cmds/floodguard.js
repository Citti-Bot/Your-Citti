if (!global.client.floodGuardState) {
	global.client.floodGuardState = {
		globalEnabled: true, // ডিফল্টভাবে শুরুতে পুরো সিস্টেমে ON থাকবে
		config: {
			maxMsg: 6,
			windowSec: 10,
			lockSec: 60
		},
		tracker: {}, // { [threadID_senderID]: [timestamps] }
		lockedUsers: {}, // { [threadID_senderID]: unlockTimestamp }
		warnCooldown: {}, // { [threadID_senderID]: lastWarnTimestamp }
		permBlocked: {}, // { [userID]: { reason, by, blockedAt, userName } }
		blockedNotiCooldown: {}, // { [userID]: lastNotiTimestamp }
		dbLoaded: false
	};
}

function isOwnerOrAdmin(senderID) {
	const id = String(senderID || "");
	const adminBot = (global.GoatBot?.config?.adminBot || []).map(String);
	const devUsers = (global.GoatBot?.config?.devUsers || []).map(String);
	return adminBot.includes(id) || devUsers.includes(id);
}

async function ensureStateLoaded(globalData) {
	const state = global.client.floodGuardState;
	if (state.dbLoaded || !globalData || typeof globalData.get !== "function")
		return;
	try {
		const savedBlocked = await globalData.get("floodGuardBlockedUsers", "data", {});
		if (savedBlocked && typeof savedBlocked === "object") {
			state.permBlocked = { ...savedBlocked, ...state.permBlocked };
		}

		const savedSettings = await globalData.get("floodGuardSystemSettings", "data", null);
		if (savedSettings && typeof savedSettings === "object") {
			if (typeof savedSettings.globalEnabled === "boolean")
				state.globalEnabled = savedSettings.globalEnabled;
			if (savedSettings.config && typeof savedSettings.config === "object")
				state.config = { ...state.config, ...savedSettings.config };
		}

		state.dbLoaded = true;
	} catch (e) {
		// ignore load error, keep defaults
	}
}

async function saveSystemSettings(globalData) {
	const state = global.client.floodGuardState;
	if (!globalData || typeof globalData.set !== "function")
		return;
	try {
		await globalData.set(
			"floodGuardSystemSettings",
			{
				globalEnabled: state.globalEnabled,
				config: state.config
			},
			"data"
		);
	} catch (e) {
		// ignore save error
	}
}

async function saveBlockedUsers(globalData) {
	const state = global.client.floodGuardState;
	if (!globalData || typeof globalData.set !== "function")
		return;
	try {
		await globalData.set("floodGuardBlockedUsers", state.permBlocked, "data");
	} catch (e) {
		// ignore save error
	}
}

function formatFloodWarning({ userName, senderID, count, windowSec, remainSec, threadName }) {
	return `╭─ • 「 𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗔𝗟𝗘𝗥𝗧 」 • ─╮
│
│ 🛡️ 𝗦𝘆𝘀𝘁𝗲𝗺 : Citti FloodGuard Active
│ 👤 𝗨𝘀𝗲𝗿   : ${userName || "User"}
│ 🆔 𝗨𝗜𝗗    : ${senderID}
│ 🏠 𝗚𝗿𝗼𝘂𝗽  : ${threadName || "Chat"}
│ ⚡ 𝗔𝗰𝘁𝗶𝘃𝗶𝘁𝘆: ${count} messages in ${windowSec}s
│ ⏳ 𝗖𝗼𝗼𝗹𝗱𝗼𝘄𝗻: ${remainSec}s temporary lock
│
│ 🔕 Please slow down! Rapid messages
│    are temporarily restricted.
│
╰────────────────────────────────╯`;
}

function formatLogGroupReport({ userName, senderID, threadName, threadID, count, windowSec, prefix }) {
	const timeStr = global.utils?.getTime ? global.utils.getTime("DD/MM/YYYY HH:mm:ss") : new Date().toLocaleString();
	return `╭─ • 「 🚨 𝗙𝗟𝗢𝗢𝗗 𝗦𝗣𝗔𝗠 𝗥𝗘𝗣𝗢𝗥𝗧 」 • ─╮
│
│ 👤 𝗦𝗽𝗮𝗺𝗺𝗲𝗿 : ${userName || "Unknown"}
│ 🆔 𝗨𝘀𝗲𝗿 𝗜𝗗 : ${senderID}
│ 🏠 𝗚𝗿𝗼𝘂𝗽   : ${threadName || "Private/Unknown"}
│ 📌 𝗚𝗿𝗼𝘂𝗽 𝗜𝗗: ${threadID}
│ ⚡ 𝗧𝗿𝗶𝗴𝗴𝗲𝗿 : ${count} msgs within ${windowSec}s
│ 🕒 𝗧𝗶𝗺𝗲    : ${timeStr}
│
│ 🔨 𝗤𝘂𝗶𝗰𝗸 𝗕𝗹𝗼𝗰𝗸 𝗖𝗼𝗺𝗺𝗮𝗻𝗱:
│ ${prefix}floodguard block ${senderID} Spamming in group
│
╰────────────────────────────────╯`;
}

function formatPermBlockNotice({ userName, userID, reason, isUnblock = false }) {
	if (isUnblock) {
		return `╭─ • 「 ✅ 𝗕𝗢𝗧 𝗔𝗖𝗖𝗘𝗦𝗦 𝗥𝗘𝗦𝗧𝗢𝗥𝗘𝗗 」 • ─╮
│
│ 👤 𝗨𝘀𝗲𝗿   : ${userName || "User"}
│ 🆔 𝗨𝗜𝗗    : ${userID}
│ 🔓 𝗦𝘁𝗮𝘁𝘂𝘀 : UNBLOCKED
│ 📝 𝗡𝗼𝘁𝗲   : ${reason || "Access restored by Nawab"}
│
│ ✨ You can now use Citti's commands again.
│
╰────────────────────────────────╯`;
	}

	return `╭─ • 「 🚫 𝗖𝗢𝗠𝗠𝗔𝗡𝗗 𝗕𝗟𝗢𝗖𝗞𝗘𝗗 」 • ─╮
│
│ 👤 𝗨𝘀𝗲𝗿   : ${userName || "User"}
│ 🆔 𝗨𝗜𝗗    : ${userID}
│ 🔒 𝗦𝘁𝗮𝘁𝘂𝘀 : PERMANENTLY BLOCKED
│ 📝 𝗥𝗲𝗮𝘀𝗼𝗻 : ${reason || "Spam / Abuse"}
│
│ ⛔ You are restricted from using any
│    Citti's commands until unblocked.
│
╰────────────────────────────────╯`;
}

function formatStatusBox({ enabled, maxMsg, windowSec, lockSec, activeLocks, permBlockedCount }) {
	return `╭─ • 「 𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗦𝗧𝗔𝗧𝗨𝗦 」 • ─╮
│
│ 🌐 𝗦𝗰𝗼𝗽𝗲   : All Groups & System
│ 🔘 𝗦𝘁𝗮𝘁𝗲   : ${enabled ? "🟢 ENABLED (ALL GROUPS)" : "🔴 DISABLED (ALL GROUPS)"}
│ 📊 𝗟𝗶𝗺𝗶𝘁   : ${maxMsg} msgs / ${windowSec}s
│ ⏳ 𝗧𝗲𝗺𝗽𝗟𝗼𝗰𝗸: ${lockSec}s
│ 🛑 𝗔𝗰𝘁𝗶𝘃𝗲   : ${activeLocks} temp locked
│ 🚫 𝗕𝗹𝗼𝗰𝗸𝗲𝗱 : ${permBlockedCount} permanent blocked
│
╰────────────────────────────────╯`;
}

function formatToggleBox(title, subtitle, detailLine = "") {
	return `╭─ • 「 ${title} 」 • ─╮
│
│ ✨ ${subtitle}${detailLine ? `\n│ ${detailLine}` : ""}
│
╰────────────────────────────────╯`;
}

async function sendToLogsGroup(api, text) {
	const logThreads = global.GoatBot?.config?.logThreadID || [];
	if (!Array.isArray(logThreads) || logThreads.length === 0)
		return;

	for (const logTid of logThreads) {
		if (!logTid) continue;
		try {
			await api.sendMessage(text, String(logTid));
		} catch (e) {
			// ignore single log thread failure
		}
	}
}

module.exports = {
	config: {
		name: "floodguard",
		aliases: ["fg", "antiflood"],
		version: "2.1",
		author: "Nawab",
		countDown: 5,
		role: 2,
		description: {
			en: "System-wide anti-flood guard with log reports and permanent user command block/unblock",
			vi: "Bảo vệ chống spam toàn hệ thống kèm báo cáo nhóm log và chặn/mở chặn lệnh"
		},
		category: "box chat",
		guide: {
			en: "   {pn} on / off: enable or disable FloodGuard for ALL groups in the system"
				+ "\n   {pn} status: view global FloodGuard status"
				+ "\n   {pn} set <maxMsg> <windowSec> <lockSec>: customize global limits"
				+ "\n   {pn} block <uid | @tag | reply> [reason]: permanently block user from using bot"
				+ "\n   {pn} unblock <uid | @tag | reply> [reason]: unblock user"
				+ "\n   {pn} blocklist: view permanently blocked users"
				+ "\n   {pn} reset: clear all active temporary locks across system"
		}
	},

	onLoad: async function ({ globalData }) {
		await ensureStateLoaded(globalData);
	},

	onStart: async function ({ args, message, event, api, usersData, globalData }) {
		const senderID = String(event.senderID || event.userID || "");
		if (!isOwnerOrAdmin(senderID))
			return;

		await ensureStateLoaded(globalData);

		const threadID = String(event.threadID);
		const state = global.client.floodGuardState;
		const sub = (args[0] || "status").toLowerCase();

		// ———————— PERMANENT COMMAND BLOCK ———————— //
		if (sub === "block") {
			let targetID = "";
			let reasonStartIndex = 2;

			if (event.messageReply?.senderID) {
				targetID = String(event.messageReply.senderID);
				reasonStartIndex = 1;
			} else if (event.mentions && Object.keys(event.mentions).length > 0) {
				targetID = String(Object.keys(event.mentions)[0]);
				reasonStartIndex = 2;
			} else if (args[1] && /^\d+$/.test(args[1])) {
				targetID = String(args[1]);
				reasonStartIndex = 2;
			}

			if (!targetID) {
				return message.reply("⚠️ Please provide a valid User ID, mention someone, or reply to their message.\nExample: floodguard block 1000123456789 Spamming commands");
			}

			if (isOwnerOrAdmin(targetID)) {
				return message.reply("⛔ You cannot block a Bot Admin or Developer.");
			}

			const reason = args.slice(reasonStartIndex).join(" ").trim() || "Spamming / Violating bot rules";
			let targetName = "User";
			if (usersData && typeof usersData.getName === "function") {
				try {
					targetName = await usersData.getName(targetID);
				} catch (e) {}
			}

			state.permBlocked[targetID] = {
				reason,
				by: senderID,
				blockedAt: Date.now(),
				userName: targetName
			};
			await saveBlockedUsers(globalData);

			const blockNotice = formatPermBlockNotice({
				userName: targetName,
				userID: targetID,
				reason,
				isUnblock: false
			});

			await message.reply(blockNotice);

			if (targetID !== threadID) {
				try {
					await api.sendMessage(blockNotice, targetID);
				} catch (e) {}
			}

			await sendToLogsGroup(
				api,
				`🔨 𝗔𝗗𝗠𝗜𝗡 𝗕𝗟𝗢𝗖𝗞 𝗔𝗖𝗧𝗜𝗢𝗡\n• User: ${targetName} (${targetID})\n• Reason: ${reason}\n• By Admin: ${senderID}`
			);
			return;
		}

		// ———————— UNBLOCK USER ———————— //
		if (sub === "unblock") {
			let targetID = "";
			let reasonStartIndex = 2;

			if (event.messageReply?.senderID) {
				targetID = String(event.messageReply.senderID);
				reasonStartIndex = 1;
			} else if (event.mentions && Object.keys(event.mentions).length > 0) {
				targetID = String(Object.keys(event.mentions)[0]);
				reasonStartIndex = 2;
			} else if (args[1] && /^\d+$/.test(args[1])) {
				targetID = String(args[1]);
				reasonStartIndex = 2;
			}

			if (!targetID) {
				return message.reply("⚠️ Please provide a valid User ID, mention someone, or reply to their message.\nExample: floodguard unblock 1000123456789 Warning resolved");
			}

			if (!state.permBlocked[targetID]) {
				return message.reply(`ℹ️ User ID ${targetID} is not in the FloodGuard block list.`);
			}

			const savedInfo = state.permBlocked[targetID];
			const targetName = savedInfo.userName || "User";
			const reason = args.slice(reasonStartIndex).join(" ").trim() || "Unblocked by Nawab";

			delete state.permBlocked[targetID];
			delete state.blockedNotiCooldown[targetID];
			await saveBlockedUsers(globalData);

			const unblockNotice = formatPermBlockNotice({
				userName: targetName,
				userID: targetID,
				reason,
				isUnblock: true
			});

			await message.reply(unblockNotice);

			if (targetID !== threadID) {
				try {
					await api.sendMessage(unblockNotice, targetID);
				} catch (e) {}
			}

			await sendToLogsGroup(
				api,
				`🔓 𝗔𝗗𝗠𝗜𝗡 𝗨𝗡𝗕𝗟𝗢𝗖𝗞 𝗔𝗖𝗧𝗜𝗢𝗡\n• User: ${targetName} (${targetID})\n• Note: ${reason}\n• By Admin: ${senderID}`
			);
			return;
		}

		// ———————— BLOCK LIST ———————— //
		if (sub === "blocklist" || sub === "list") {
			const entries = Object.entries(state.permBlocked);
			if (entries.length === 0) {
				return message.reply(
					formatToggleBox(
						"𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗕𝗟𝗢𝗖𝗞𝗟𝗜𝗦𝗧",
						"No users are permanently blocked right now."
					)
				);
			}

			const lines = entries.map(([uid, info], idx) => {
				return `│ ${idx + 1}. ${info.userName || "User"} (${uid})\n│    📝 ${info.reason || "No reason"}`;
			});

			return message.reply(
				`╭─ • 「 🚫 𝗕𝗟𝗢𝗖𝗞𝗘𝗗 𝗨𝗦𝗘𝗥𝗦 (${entries.length}) 」 • ─╮\n│\n${lines.join("\n│\n")}\n│\n╰────────────────────────────────╯`
			);
		}

		// ———————— SYSTEM-WIDE ON / OFF / RESET / SET / STATUS ———————— //
		if (sub === "on") {
			state.globalEnabled = true;
			await saveSystemSettings(globalData);
			return message.reply(
				formatToggleBox(
					"𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗢𝗡",
					"FloodGuard is now ACTIVE across ALL groups.",
					`⚡ Limit: ${state.config.maxMsg} msgs / ${state.config.windowSec}s`
				)
			);
		}

		if (sub === "off") {
			state.globalEnabled = false;
			await saveSystemSettings(globalData);
			return message.reply(
				formatToggleBox(
					"𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗢𝗙𝗙",
					"FloodGuard has been DISABLED across ALL groups."
				)
			);
		}

		if (sub === "reset") {
			const cleared = Object.keys(state.lockedUsers).length;
			state.lockedUsers = {};
			state.tracker = {};
			state.warnCooldown = {};
			return message.reply(
				formatToggleBox(
					"𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗥𝗘𝗦𝗘𝗧",
					`Cleared ${cleared} temporary lock(s) across the system.`
				)
			);
		}

		if (sub === "set") {
			const maxMsg = parseInt(args[1], 10);
			const windowSec = parseInt(args[2], 10);
			const lockSec = parseInt(args[3], 10);

			if (
				Number.isNaN(maxMsg) || maxMsg < 3 || maxMsg > 30 ||
				Number.isNaN(windowSec) || windowSec < 3 || windowSec > 120 ||
				Number.isNaN(lockSec) || lockSec < 10 || lockSec > 3600
			) {
				return message.reply(
					"⚠️ Invalid values.\nUsage: floodguard set <maxMsg: 3-30> <windowSec: 3-120> <lockSec: 10-3600>\nExample: floodguard set 6 10 60"
				);
			}

			state.globalEnabled = true;
			state.config = { maxMsg, windowSec, lockSec };
			await saveSystemSettings(globalData);

			return message.reply(
				formatToggleBox(
					"𝗙𝗟𝗢𝗢𝗗 𝗚𝗨𝗔𝗥𝗗 : 𝗨𝗣𝗗𝗔𝗧𝗘𝗗",
					`Global rule updated: ${maxMsg} msgs / ${windowSec}s`,
					`⏳ Temp lock duration: ${lockSec}s (All Groups)`
				)
			);
		}

		const now = Date.now();
		const activeLocks = Object.values(state.lockedUsers).filter(exp => exp > now).length;

		return message.reply(
			formatStatusBox({
				enabled: Boolean(state.globalEnabled),
				maxMsg: state.config.maxMsg,
				windowSec: state.config.windowSec,
				lockSec: state.config.lockSec,
				activeLocks,
				permBlockedCount: Object.keys(state.permBlocked).length
			})
		);
	},

	onAnyEvent: async function ({ event, message, api, usersData, threadsData, globalData }) {
		const state = global.client.floodGuardState;
		await ensureStateLoaded(globalData);

		const threadID = String(event.threadID || "");
		const senderID = String(event.senderID || event.userID || "");
		if (!threadID || !senderID)
			return;

		const botID = String(global.GoatBot?.botID || "");
		if (senderID === botID || isOwnerOrAdmin(senderID))
			return;

		const prefix = global.utils?.getPrefix ? global.utils.getPrefix(threadID) : (global.GoatBot?.config?.prefix || "!");
		const body = (event.body || "").trim();

		// পার্মানেন্ট ব্লক ইউজার চেক (FloodGuard on/off যাই থাকুক, ব্লক ইউজার ব্লকই থাকবে)
		if (state.permBlocked[senderID]) {
			if (body.startsWith(prefix)) {
				const now = Date.now();
				const lastNoti = state.blockedNotiCooldown[senderID] || 0;
				if (now - lastNoti >= 60000) {
					state.blockedNotiCooldown[senderID] = now;
					const info = state.permBlocked[senderID];
					await message.reply(
						formatPermBlockNotice({
							userName: info.userName || "User",
							userID: senderID,
							reason: info.reason,
							isUnblock: false
						})
					);
				}
			}
			return;
		}

		// সিস্টেম-ব্যাপী FloodGuard অফ থাকলে এখান থেকেই রিটার্ন করবে
		if (!state.globalEnabled)
			return;

		const cfg = state.config;
		const key = `${threadID}_${senderID}`;
		const now = Date.now();

		// টেম্পোরারি ফ্লাড লক চেক
		if (state.lockedUsers[key] && state.lockedUsers[key] > now) {
			const remainSec = Math.ceil((state.lockedUsers[key] - now) / 1000);
			const lastWarn = state.warnCooldown[key] || 0;
			if (now - lastWarn >= 15000) {
				state.warnCooldown[key] = now;
				let userName = "User";
				if (usersData && typeof usersData.getName === "function") {
					try {
						userName = await usersData.getName(senderID);
					} catch (e) {}
				}

				let threadName = "Chat";
				if (event.isGroup && threadsData && typeof threadsData.get === "function") {
					const tData = await threadsData.get(threadID);
					if (tData?.threadName)
						threadName = tData.threadName;
				}

				await message.reply(
					formatFloodWarning({
						userName,
						senderID,
						count: cfg.maxMsg,
						windowSec: cfg.windowSec,
						remainSec,
						threadName
					})
				);
			}
			return;
		}

		// টাইম-উইন্ডো স্প্যাম ট্র্যাকিং
		const windowMs = cfg.windowSec * 1000;
		const list = (state.tracker[key] || []).filter(ts => now - ts < windowMs);
		list.push(now);
		state.tracker[key] = list;

		if (list.length >= cfg.maxMsg) {
			delete state.tracker[key];
			const unlockAt = now + (cfg.lockSec * 1000);
			state.lockedUsers[key] = unlockAt;
			state.warnCooldown[key] = now;

			let userName = "User";
			if (usersData && typeof usersData.getName === "function") {
				try {
					userName = await usersData.getName(senderID);
				} catch (e) {}
			}

			let threadName = "Private Chat";
			if (event.isGroup && threadsData && typeof threadsData.get === "function") {
				const tData = await threadsData.get(threadID);
				if (tData?.threadName)
					threadName = tData.threadName;
			}

			// গ্রুপে সতর্কবার্তা
			await message.reply(
				formatFloodWarning({
					userName,
					senderID,
					count: cfg.maxMsg,
					windowSec: cfg.windowSec,
					remainSec: cfg.lockSec,
					threadName
				})
			);

			// লগ গ্রুপে বিস্তারিত রিপোর্ট
			await sendToLogsGroup(
				api,
				formatLogGroupReport({
					userName,
					senderID,
					threadName,
					threadID,
					count: cfg.maxMsg,
					windowSec: cfg.windowSec,
					prefix
				})
			);
		}
	}
};
