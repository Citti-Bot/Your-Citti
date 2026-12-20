const { getTime, drive } = global.utils;
if (!global.temp.welcomeEvent)
	global.temp.welcomeEvent = {};

async function safeChangeNickname(api, threadID, userID, nickname) {
	const tid = String(threadID);
	const uid = String(userID);
	const nick = String(nickname ?? "");

	try {
		if (typeof api.setNickname === "function") {
			return await api.setNickname(nick, tid, uid);
		}
		if (typeof api.changeNickname === "function") {
			return await api.changeNickname(nick, tid, uid);
		}
		if (typeof api.changeThreadNickname === "function") {
			return await api.changeThreadNickname(nick, tid, uid);
		}
	} catch (err) {
		console.log("safeChangeNickname skipped:", err?.message || err);
	}
	return null;
}

module.exports = {
	config: {
		name: "welcome",
		version: "1.7",
		author: "Nawab",
		category: "events"
	},

	langs: {
		vi: {
			session1: "sáng",
			session2: "trưa",
			session3: "chiều",
			session4: "tối",
			welcomeMessage: "Cảm ơn bạn đã mời tôi vào nhóm!\nPrefix bot: %1\nĐể xem danh sách lệnh hãy nhập: %1help",
			multiple1: "bạn",
			multiple2: "các bạn",
			defaultWelcomeMessage: "Xin chào {userName}.\nChào mừng bạn đến với {boxName}.\nChúc bạn có buổi {session} vui vẻ!"
		},
		en: {
			session1: "morning",
			session2: "noon",
			session3: "afternoon",
			session4: "evening",
			welcomeMessage: "Hi, I'm Citti. Citti The Bot.\nSpeed 1 Terahertz, Memory 1 Zettabyte \n❤️Thank you for inviting me to the group\nBot prefix: %1\nTo view the list of commands, please enter: %1help",
			multiple1: "you",
			multiple2: "you guys",
			defaultWelcomeMessage: `Hello {userName}.\nWelcome {multiple} to the chat group: {boxName}\nHave a nice {session} 😊`
		}
	},

	onStart: async ({ threadsData, message, event, api, getLang }) => {
		if (event.logMessageType == "log:subscribe")
			return async function () {
				const hours = getTime("HH");
				const { threadID } = event;
				const { nickNameBot } = global.GoatBot.config;
				const prefix = global.utils.getPrefix(threadID);
				const dataAddedParticipants = event.logMessageData?.addedParticipants || [];

				// if new member is bot
				if (dataAddedParticipants.some((item) => item.userFbId == api.getCurrentUserID())) {
					if (nickNameBot) {
						await safeChangeNickname(api, threadID, api.getCurrentUserID(), nickNameBot);
					}
					return message.send(getLang("welcomeMessage", prefix));
				}

				// if new member:
				if (!global.temp.welcomeEvent[threadID])
					global.temp.welcomeEvent[threadID] = {
						joinTimeout: null,
						dataAddedParticipants: []
					};

				// push new member to array
				global.temp.welcomeEvent[threadID].dataAddedParticipants.push(...dataAddedParticipants);
				// if timeout is set, clear it
				clearTimeout(global.temp.welcomeEvent[threadID].joinTimeout);

				// set new timeout
				global.temp.welcomeEvent[threadID].joinTimeout = setTimeout(async function () {
					try {
						const threadData = await threadsData.get(threadID);
						if (threadData.settings.sendWelcomeMessage == false)
							return;
						const addedList = global.temp.welcomeEvent[threadID]?.dataAddedParticipants || [];
						const dataBanned = threadData.data.banned_ban || [];
						const threadName = threadData.threadName;
						const userName = [],
							mentions = [];
						let multiple = false;

						if (addedList.length > 1)
							multiple = true;

						for (const user of addedList) {
							if (dataBanned.some((item) => item.id == user.userFbId))
								continue;
							userName.push(user.fullName);
							mentions.push({
								tag: user.fullName,
								id: user.userFbId
							});
						}
						if (userName.length == 0) return;

						let { welcomeMessage = getLang("defaultWelcomeMessage") } = threadData.data;
						const form = {
							mentions: welcomeMessage.match(/\{userNameTag\}/g) ? mentions : null
						};
						welcomeMessage = welcomeMessage
							.replace(/\{userName\}|\{userNameTag\}/g, userName.join(", "))
							.replace(/\{boxName\}|\{threadName\}/g, threadName)
							.replace(
								/\{multiple\}/g,
								multiple ? getLang("multiple2") : getLang("multiple1")
							)
							.replace(
								/\{session\}/g,
								hours <= 10
									? getLang("session1")
									: hours <= 12
										? getLang("session2")
										: hours <= 18
											? getLang("session3")
											: getLang("session4")
							);

						form.body = welcomeMessage;

						if (threadData.data.welcomeAttachment) {
							const files = threadData.data.welcomeAttachment;
							const attachments = files.reduce((acc, file) => {
								acc.push(drive.getFile(file, "stream"));
								return acc;
							}, []);
							form.attachment = (await Promise.allSettled(attachments))
								.filter(({ status }) => status == "fulfilled")
								.map(({ value }) => value);
						}
						await message.send(form);
					} catch (err) {
						console.log("welcome event error:", err?.message || err);
					} finally {
						delete global.temp.welcomeEvent[threadID];
					}
				}, 1500);
			};
	}
};
