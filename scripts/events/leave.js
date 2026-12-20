const { getTime, drive } = global.utils;

async function resolveUserName(uid, { api, usersData, threadData, event }) {
	const id = String(uid || "");
	if (!id) return "Unknown User";

	// ১. usersData
	try {
		const name = await usersData?.getName?.(id);
		if (name && String(name).trim() && !["null", "undefined", "unknown"].includes(String(name).trim().toLowerCase())) {
			return String(name).trim();
		}
	} catch (_) {}

	// ২. threadData.members / userInfo / nicknames (আগে গ্রুপে থাকলে সবচেয়ে নির্ভরযোগ্য)
	try {
		const members = Array.isArray(threadData?.members) ? threadData.members : [];
		const fromMembers = members.find(m => String(m?.userID || m?.id) === id)?.name;
		if (fromMembers && String(fromMembers).trim()) {
			return String(fromMembers).trim();
		}

		const userInfo = Array.isArray(threadData?.userInfo) ? threadData.userInfo : [];
		const fromUserInfo = userInfo.find(u => String(u?.id || u?.userID) === id)?.name;
		if (fromUserInfo && String(fromUserInfo).trim()) {
			return String(fromUserInfo).trim();
		}

		const nick = threadData?.nicknames?.[id];
		if (nick && String(nick).trim()) {
			return String(nick).trim();
		}
	} catch (_) {}

	// ৩. api.getUserInfo
	try {
		if (typeof api?.getUserInfo === "function") {
			const info = await new Promise((resolve) => {
				api.getUserInfo(id, (err, res) => resolve(err ? null : res));
			});
			const fbName = info?.[id]?.name || info?.[id]?.alternateName;
			if (fbName && String(fbName).trim()) {
				return String(fbName).trim();
			}
		}
	} catch (_) {}

	// ৪. event.logMessageBody থেকে নাম বের করার চেষ্টা (যেমন: "X left the group." / "A removed B from the group.")
	try {
		const body = String(event?.logMessageBody || "");
		const removedMatch = body.match(/removed\s+(.+?)\s+from\s+the\s+group/i);
		if (removedMatch?.[1]) return removedMatch[1].trim();

		const leftMatch = body.match(/^(.+?)\s+left\s+the\s+group/i);
		if (leftMatch?.[1]) return leftMatch[1].trim();
	} catch (_) {}

	return "Unknown User";
}

module.exports = {
	config: {
		name: "leave",
		version: "1.4.1",
		author: "NTKhang",
		category: "events"
	},

	langs: {
		vi: {
			session1: "sáng",
			session2: "trưa",
			session3: "chiều",
			session4: "tối",
			leaveType1: "tự rời",
			leaveType2: "bị kick",
			defaultLeaveMessage: "{userName} đã {type} khỏi nhóm"
		},
		en: {
			session1: "morning",
			session2: "noon",
			session3: "afternoon",
			session4: "evening",
			leaveType1: "left",
			leaveType2: "was kicked from",
			defaultLeaveMessage: "{userName} {type} the group"
		}
	},

	onStart: async ({ threadsData, message, event, api, usersData, getLang }) => {
		if (event.logMessageType == "log:unsubscribe")
			return async function () {
				const { threadID } = event;
				const threadData = await threadsData.get(threadID);
				if (!threadData?.settings?.sendLeaveMessage)
					return;

				const leftParticipantFbId = String(event.logMessageData?.leftParticipantFbId || "");
				if (!leftParticipantFbId || leftParticipantFbId == String(api.getCurrentUserID()))
					return;

				const hours = getTime("HH");
				const threadName = threadData.threadName || "Unknown Group";
				const userName = await resolveUserName(leftParticipantFbId, {
					api,
					usersData,
					threadData,
					event
				});

				let { leaveMessage = getLang("defaultLeaveMessage") } = threadData.data || {};
				const form = {
					mentions: /\{userNameTag\}/.test(leaveMessage) ? [{
						tag: userName,
						id: leftParticipantFbId
					}] : undefined
				};

				leaveMessage = leaveMessage
					.replace(/\{userName\}|\{userNameTag\}/g, userName)
					.replace(/\{type\}/g, leftParticipantFbId == String(event.author) ? getLang("leaveType1") : getLang("leaveType2"))
					.replace(/\{threadName\}|\{boxName\}/g, threadName)
					.replace(/\{time\}/g, hours)
					.replace(/\{session\}/g, hours <= 10 ?
						getLang("session1") :
						hours <= 12 ?
							getLang("session2") :
							hours <= 18 ?
								getLang("session3") :
								getLang("session4")
					);

				form.body = leaveMessage;

				if (threadData.data?.leaveAttachment) {
					const files = threadData.data.leaveAttachment;
					const attachments = files.reduce((acc, file) => {
						acc.push(drive.getFile(file, "stream"));
						return acc;
					}, []);
					form.attachment = (await Promise.allSettled(attachments))
						.filter(({ status }) => status == "fulfilled")
						.map(({ value }) => value);
				}

				if (!form.mentions) delete form.mentions;
				return message.send(form);
			};
	}
};
