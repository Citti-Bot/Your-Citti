module.exports = {
	config: {
		name: "count",
		aliases: ["c"],
		version: "1.4",
		author: "Nawab",
		countDown: 5,
		role: 0,
		description: {
			vi: "Xem số lượng tin nhắn của tất cả thành viên hoặc bản thân (tính từ lúc bot vào nhóm)",
			en: "View the number of messages of all members or yourself (since the bot joined the group)"
		},
		category: "box chat",
		guide: {
			vi: "   {pn}: dùng để xem số lượng tin nhắn của bạn"
				+ "\n   {pn} @tag: dùng để xem số lượng tin nhắn của những người được tag"
				+ "\n   {pn} all: dùng để xem số lượng tin nhắn của tất cả thành viên",
			en: "   {pn}: used to view the number of messages of you"
				+ "\n   {pn} @tag: used to view the number of messages of those tagged"
				+ "\n   {pn} all: used to view the number of messages of all members"
		}
	},

	langs: {
		vi: {
			count: "Số tin nhắn của các thành viên:",
			endMessage: "Những người không có tên trong danh sách là chưa gửi tin nhắn nào.",
			page: "Trang [%1/%2]",
			reply: "Phản hồi tin nhắn này kèm số trang để xem tiếp",
			result: "%1 hạng %2 với %3 tin nhắn",
			yourResult: "Bạn đứng hạng %1 và đã gửi %2 tin nhắn trong nhóm này",
			invalidPage: "Số trang không hợp lệ",
			noData: "Chưa có dữ liệu tin nhắn của người này."
		},
		en: {
			count: "Number of messages of members:",
			endMessage: "Those who do not have a name in the list have not sent any messages.",
			page: "Page [%1/%2]",
			reply: "Reply to this message with the page number to view more",
			result: "%1 rank %2 with %3 messages",
			yourResult: "You are ranked %1 and have sent %2 messages in this group",
			invalidPage: "Invalid page number",
			noData: "No message data found for this user yet."
		}
	},

	onStart: async function ({ args, threadsData, message, event, api, commandName, getLang }) {
		const { threadID, senderID } = event;
		const threadData = await threadsData.get(threadID);
		const members = Array.isArray(threadData?.members) ? threadData.members : [];
		const threadInfo = await api.getThreadInfo(threadID);
		const usersInGroup = Array.isArray(threadInfo?.participantIDs) ? threadInfo.participantIDs : [];

		// ব্যানড ক্যারেক্টার (যদি নির্দিষ্ট কোনো অদৃশ্য ক্যারেক্টার ব্লক করতে চান, তবে এখানে বসান)
		const bannedChar = "";

		let arraySort = [];
		for (const user of members) {
			if (!user || !usersInGroup.includes(user.userID)) continue;
			const rawName = String(user.name || `Uid: ${user.userID}`);
			const safeName = bannedChar && rawName.includes(bannedChar) ? `Uid: ${user.userID}` : rawName;

			arraySort.push({
				name: safeName,
				count: Number(user.count) || 0,
				uid: user.userID
			});
		}

		arraySort.sort((a, b) => b.count - a.count);
		arraySort.forEach((item, index) => {
			item.stt = index + 1;
		});

		if (args[0]) {
			if (args[0].toLowerCase() === "all") {
				const endMessage = getLang("endMessage");
				const activeMembers = arraySort.filter((item) => item.count > 0);

				if (activeMembers.length === 0) {
					return message.reply(endMessage);
				}

				let msg = getLang("count");
				for (const item of activeMembers) {
					msg += `\n${item.stt}/ ${item.name}: ${item.count}`;
				}

				// মেসেজ খুব বড় হলে বা ৫০ জনের বেশি হলে প্যাজিনেশন
				if ((msg + "\n\n" + endMessage).length > 19999 || activeMembers.length > 50) {
					const splitPage = global.utils.splitPage(activeMembers, 50);
					let page = parseInt(args[1], 10);
					if (isNaN(page) || page < 1 || page > splitPage.totalPage) {
						page = 1;
					}

					const pageItems = splitPage.allPage[page - 1] || [];
					let pageMsg = getLang("count");
					for (const item of pageItems) {
						pageMsg += `\n${item.stt}/ ${item.name}: ${item.count}`;
					}
					pageMsg += `\n\n${getLang("page", page, splitPage.totalPage)}`
						+ `\n${getLang("reply")}`
						+ `\n\n${endMessage}`;

					return message.reply(pageMsg, (err, info) => {
						if (err) return message.err(err);
						global.GoatBot.onReply.set(info.messageID, {
							commandName,
							messageID: info.messageID,
							splitPage,
							author: senderID
						});
					});
				}

				return message.reply(`${msg}\n\n${endMessage}`);
			}

			if (event.mentions && Object.keys(event.mentions).length > 0) {
				let msg = "";
				for (const id in event.mentions) {
					const findUser = arraySort.find((item) => String(item.uid) === String(id));
					if (findUser) {
						msg += `\n${getLang("result", findUser.name, findUser.stt, findUser.count)}`;
					} else {
						const mentionName = event.mentions[id].replace("@", "");
						msg += `\n${mentionName}: ${getLang("noData")}`;
					}
				}
				return message.reply(msg.trim());
			}
		}

		// নিজের মেসেজ কাউন্ট
		const findUser = arraySort.find((item) => String(item.uid) === String(senderID));
		if (!findUser) {
			return message.reply(getLang("noData"));
		}
		return message.reply(getLang("yourResult", findUser.stt, findUser.count));
	},

	onReply: ({ message, event, Reply, commandName, getLang }) => {
		const { senderID, body } = event;
		const { author, splitPage } = Reply;
		if (String(author) !== String(senderID)) return;

		const page = parseInt(body, 10);
		if (isNaN(page) || page < 1 || page > splitPage.totalPage) {
			return message.reply(getLang("invalidPage"));
		}

		const endMessage = getLang("endMessage");
		const pageItems = splitPage.allPage[page - 1] || [];

		let msg = getLang("count");
		for (const item of pageItems) {
			msg += `\n${item.stt}/ ${item.name}: ${item.count}`;
		}
		msg += `\n\n${getLang("page", page, splitPage.totalPage)}`
			+ `\n${getLang("reply")}`
			+ `\n\n${endMessage}`;

		return message.reply(msg, (err, info) => {
			if (err) return message.err(err);
			message.unsend(Reply.messageID);
			global.GoatBot.onReply.set(info.messageID, {
				commandName,
				messageID: info.messageID,
				splitPage,
				author: senderID
			});
		});
	},

	onChat: async ({ usersData, threadsData, event }) => {
		const { senderID, threadID } = event;
		if (!senderID || !threadID) return;

		const members = (await threadsData.get(threadID, "members")) || [];
		const findMember = members.find((user) => String(user.userID) === String(senderID));

		if (!findMember) {
			members.push({
				userID: senderID,
				name: await usersData.getName(senderID),
				nickname: null,
				inGroup: true,
				count: 1
			});
		} else {
			findMember.count = (Number(findMember.count) || 0) + 1;
		}

		await threadsData.set(threadID, members, "members");
	}
};
