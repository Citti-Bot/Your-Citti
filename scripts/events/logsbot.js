const { getTime } = global.utils;

module.exports = {
	config: {
		name: "logsbot",
		isBot: true,
		version: "1.4.1",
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

	onStart: async ({ usersData, threadsData, event, api, getLang, message }) => {
		const botID = String(api.getCurrentUserID());
		const logMessageType = event?.logMessageType;
		const addedParticipants = event?.logMessageData?.addedParticipants || [];
		const leftParticipantFbId = event?.logMessageData?.leftParticipantFbId;

		const isAdded =
			logMessageType == "log:subscribe" &&
			addedParticipants.some(item => String(item.userFbId) == botID);

		const isKicked =
			logMessageType == "log:unsubscribe" &&
			String(leftParticipantFbId) == botID;

		if (!isAdded && !isKicked)
			return;

		const author = String(event.author || "");
		const threadID = String(event.threadID || "");

		if (!author || author == botID)
			return;

		let msg = getLang("title");
		let threadName = "Unknown Group";
		let authorName = "Unknown User";

		try {
			authorName = (await usersData.getName(author)) || "Unknown User";
		} catch (e) {
			authorName = "Unknown User";
		}

		if (isAdded) {
			try {
				const threadInfo = await api.getThreadInfo(threadID);
				threadName = threadInfo?.threadName || "Unknown Group";
			} catch (e) {
				threadName = "Unknown Group";
			}
			msg += getLang("added", authorName);
		}
		else if (isKicked) {
			try {
				const threadData = await threadsData.get(threadID);
				threadName = threadData?.threadName || "Unknown Group";
			} catch (e) {
				threadName = "Unknown Group";
			}
			msg += getLang("kicked", authorName);
		}

		const time = getTime("DD/MM/YYYY HH:mm:ss");
		msg += getLang("footer", author, threadName, threadID, time);

		const logGroupID = String(
			global.GoatBot?.config?.logsBot?.groupID ||
			global.GoatBot?.config?.logGroupID ||
			"1843831303531880"
		);

		try {
			if (message && typeof message.send === "function") {
				const info = await message.send(msg, logGroupID);
				console.log("Logsbot Sent:", info?.messageID || "OK");
				return;
			}

			await new Promise((resolve, reject) => {
				api.sendMessage(msg, logGroupID, (err, info) => {
					if (err) return reject(err);
					resolve(info);
				});
			});
			console.log("Logsbot Sent: OK");
		} catch (err) {
			console.error("Logsbot Error:", err?.message || JSON.stringify(err));
		}
	}
};
