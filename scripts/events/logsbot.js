const { getTime } = global.utils;

const BOT_NICKNAME = "💚[Your Citti]💚"; // প্রয়োজনমতো নিজের nickname বদলে নিন

function sendMessageSafe(api, msg, threadID, replyToMessage = null) {
	const cleanThreadID = String(threadID);
	const cleanReplyID = replyToMessage ? String(replyToMessage) : undefined;

	// আপনার sendMessage.js Promise-only (3rd arg = replyToMessage)
	if (api.sendMessage.constructor?.name === "AsyncFunction" && typeof cleanReplyID === "string") {
		return api.sendMessage(msg, cleanThreadID, cleanReplyID);
	}
	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return api.sendMessage(msg, cleanThreadID);
	}

	// অন্য কোনো FCA ফর্কে ফিরে গেলে callback fallback
	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info));
		if (cleanReplyID) {
			api.sendMessage(msg, cleanThreadID, cb, cleanReplyID);
		} else {
			api.sendMessage(msg, cleanThreadID, cb);
		}
	});
}

async function setBotNicknameSafe(api, threadID, botID, nickname) {
	const tid = String(threadID);
	const uid = String(botID);

	if (typeof api.changeNickname === "function") {
		try {
			const res = api.changeNickname(nickname, tid, uid);
			if (res && typeof res.then === "function") await res;
			return true;
		} catch (_) {
			try {
				await new Promise((resolve, reject) => {
					api.changeNickname(nickname, tid, uid, (err) => (err ? reject(err) : resolve()));
				});
				return true;
			} catch (e) {
				console.error("Auto-nickname error (changeNickname):", e?.message || e);
			}
		}
	}

	if (typeof api.nickname === "function") {
		try {
			const res = api.nickname(nickname, tid, uid);
			if (res && typeof res.then === "function") await res;
			return true;
		} catch (e) {
			console.error("Auto-nickname error (nickname):", e?.message || e);
		}
	}

	return false;
}

module.exports = {
	config: {
		name: "logsbot",
		isBot: true,
		version: "1.5.0",
		author: "Nawab",
		envConfig: {
			allow: true
		},
		category: "events"
	},

	langs: {
		en: {
			title: "====== Bot logs ======",
			added: "\n✅\nEvent:  bot has been added to a new group\n- Added by: %1",
			kicked: "\n❌\nEvent: bot has been kicked\n- Kicked by: %1",
			footer: "\n- User ID: %1\n- Group: %2\n- Group ID: %3\n- Time: %4"
		}
	},

	onStart: async ({ usersData, threadsData, event, api, getLang }) => {
		const botID = String(api.getCurrentUserID());
		const logMessageType = event?.logMessageType;
		const addedParticipants = event?.logMessageData?.addedParticipants || [];
		const leftParticipantFbId = event?.logMessageData?.leftParticipantFbId;

		const isAdded =
			logMessageType === "log:subscribe" &&
			addedParticipants.some(item => String(item.userFbId) === botID);

		const isKicked =
			logMessageType === "log:unsubscribe" &&
			String(leftParticipantFbId) === botID;

		if (!isAdded && !isKicked)
			return;

		const author = String(event.author || "");
		const threadID = String(event.threadID || "");

		if (!author || author === botID)
			return;

		let msg = getLang("title");
		let threadName = "Unknown Group";
		let authorName = "Unknown User";

		try {
			authorName = (await usersData.getName(author)) || "Unknown User";
		} catch (_) {
			authorName = "Unknown User";
		}

		if (isAdded) {
			// অ্যাড হওয়ার সাথে সাথে নিজের nickname সেট করার চেষ্টা
			await setBotNicknameSafe(api, threadID, botID, BOT_NICKNAME);

			try {
				const threadData = await threadsData.get(threadID);
				threadName = threadData?.threadName || "Unknown Group";
			} catch (_) {}

			if (threadName === "Unknown Group" && typeof api.getThreadInfo === "function") {
				try {
					const threadInfo = await api.getThreadInfo(threadID);
					threadName = threadInfo?.threadName || "Unknown Group";
				} catch (_) {}
			}
			msg += getLang("added", authorName);
		}
		else if (isKicked) {
			try {
				const threadData = await threadsData.get(threadID);
				threadName = threadData?.threadName || "Unknown Group";
			} catch (_) {
				threadName = "Unknown Group";
			}
			msg += getLang("kicked", authorName);
		}

		const time = getTime("DD/MM/YYYY HH:mm:ss");
		msg += getLang("footer", author, threadName, threadID, time);

		const cfg = global.GoatBot?.config || {};
		const rawTargets = [
			...(Array.isArray(cfg.logThreadID) ? cfg.logThreadID : []),
			cfg.logGroupID,
			cfg.logsBot?.groupID,
			"1843831303531880"
		]
			.map(id => String(id || "").trim())
			.filter(Boolean);

		const logTargets = [...new Set(rawTargets)];

		for (const targetID of logTargets) {
			try {
				await sendMessageSafe(api, msg, targetID);
				console.log("Logsbot Sent to:", targetID);
			} catch (err) {
				const details =
					err?.errorDescription ||
					err?.message ||
					err?.error ||
					JSON.stringify(err, Object.getOwnPropertyNames(err || {}));
				console.error(`Logsbot Error (${targetID}):`, details);
			}
		}
	}
};
