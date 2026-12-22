function toMsgId(id) {
	if (id === undefined || id === null || id === "") return undefined;
	return String(id).valueOf();
}

async function sendMessageSafe(api, msg, threadID, replyToMessage = null) {
	const tid = String(threadID);
	const cleanReplyID = toMsgId(replyToMessage);

	if (typeof api.sendMessage !== "function") {
		throw new Error("api.sendMessage is not a function");
	}

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return cleanReplyID
			? api.sendMessage(msg, tid, cleanReplyID)
			: api.sendMessage(msg, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const maybePromise = cleanReplyID
				? api.sendMessage(msg, tid, cb, cleanReplyID)
				: api.sendMessage(msg, tid, cb);

			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then(resolve).catch(reject);
			}
		} catch (err) {
			reject(err);
		}
	});
}

async function removeGroupSafe(api, threadID) {
	const tid = String(threadID);
	if (typeof api.deleteThread === "function") {
		return api.deleteThread(tid);
	}
	if (typeof api.removeUserFromGroup === "function" && typeof api.getCurrentUserID === "function") {
		const botID = String(api.getCurrentUserID());
		return api.removeUserFromGroup(botID, tid);
	}
	throw new Error("No deleteThread/removeUserFromGroup method available");
}

async function unsendSafe(api, messageID) {
	if (!messageID || typeof api.unsendMessage !== "function") return;
	try {
		await api.unsendMessage(String(messageID));
	} catch (_) {}
}

module.exports = {
	config: {
		name: "pending",
		aliases: ["pen", "p"],
		version: "1.0.2",
		author: "AkHi",
		countDown: 5,
		role: 2,
		shortDescription: "Group pending management",
		longDescription: "Show pending list, use for approve or remove",
		category: "admin",
		guide: "{pn} to show all pending requests."
	},

	onStart: async function ({ api, event }) {
		const threadID = String(event.threadID);
		const messageID = toMsgId(event.messageID);
		const senderID = String(event.senderID);

		try {
			const spam = typeof api.getThreadList === "function"
				? await api.getThreadList(100, null, ["OTHER"]).catch(() => [])
				: [];
			const pending = typeof api.getThreadList === "function"
				? await api.getThreadList(100, null, ["PENDING"]).catch(() => [])
				: [];

			const list = [...(spam || []), ...(pending || [])].filter(
				(group) => group && group.isSubscribed && group.isGroup
			);

			if (list.length === 0) {
				return sendMessageSafe(api, "There are no pending requests ❎", threadID, messageID);
			}

			let msg = "👑 𝐏𝐄𝐍𝐃𝐈𝐍𝐆 𝐆𝐑𝐎𝐔𝐏 𝐋𝐈𝐒𝐓 👑\n━━━━━━━━━━━━━━━━━━\n";
			list.forEach((item, index) => {
				msg += `${index + 1}. 📂 Name: ${item.name || "Unknown"}\n🆔 ID: ${item.threadID}\n━━━━━━━━━━━━━━━━━━\n`;
			});

			msg += "\n✓ Reply with [number/all] to Approve!\n× Reply with [number r/all r] to Remove.\n× Reply with [c] to Cancel.";

			const info = await sendMessageSafe(api, msg, threadID, messageID);
			if (info?.messageID && global.GoatBot?.onReply) {
				global.GoatBot.onReply.set(String(info.messageID), {
					commandName: module.exports.config.name,
					messageID: String(info.messageID),
					author: senderID,
					pendingList: list
				});
			}
			return info;
		} catch (e) {
			console.error("Pending onStart Error:", e?.message || e);
			return sendMessageSafe(api, "Sorry, something went wrong while fetching list.", threadID, messageID);
		}
	},

	onReply: async function ({ api, event, Reply }) {
		const threadID = String(event.threadID);
		const messageID = toMsgId(event.messageID);
		const senderID = String(event.senderID);
		const { pendingList = [], author, messageID: replyMsgID } = Reply || {};

		if (senderID !== String(author)) return;

		const input = (event.body || "").toLowerCase().trim();
		const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

		let senderName = "Admin";
		try {
			if (typeof api.getUserInfo === "function") {
				const userInfo = await api.getUserInfo(senderID);
				senderName = userInfo?.[senderID]?.name || "Admin";
			}
		} catch (_) {}

		// ১. ক্যানসেল অপারেশন (c)
		if (input === "c") {
			await unsendSafe(api, replyMsgID);
			if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
			return sendMessageSafe(api, "✅ Operation Cancelled Successfully.", threadID);
		}

		// ২. সব অ্যাপ্রুভ (all)
		if (input === "all") {
			await sendMessageSafe(api, `⏳ ${pendingList.length} Request Approve processing ⌛`, threadID);
			let count = 0;
			for (const item of pendingList) {
				await delay(2500);
				try {
					await sendMessageSafe(
						api,
						`😀 Congratulations! Your group has been approved by ${senderName} 💚.`,
						item.threadID
					);
					count++;
				} catch (e) {
					console.log(`Error approving: ${item.threadID}`);
				}
			}
			if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
			return sendMessageSafe(api, `✅ ${count} Request Approved Successfully`, threadID);
		}

		// ৩. সব রিমুভ (all r)
		if (input === "all r") {
			await sendMessageSafe(api, `⏳ ${pendingList.length} Request Remove processing`, threadID);
			let count = 0;
			for (const item of pendingList) {
				await delay(2500);
				try {
					await removeGroupSafe(api, item.threadID);
					count++;
				} catch (e) {
					console.log(`Error deleting: ${item.threadID}`);
				}
			}
			if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
			return sendMessageSafe(api, `✅ ${count} Request Remove Successfully.`, threadID);
		}

		// ৪. সিঙ্গেল রিমুভ (নাম্বার r)
		if (input.endsWith(" r")) {
			const index = parseInt(input.split(" ")[0], 10) - 1;
			if (!Number.isNaN(index) && pendingList[index]) {
				const group = pendingList[index];
				await removeGroupSafe(api, group.threadID);
				if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
				return sendMessageSafe(api, `✅ Group '${group.name}' has been removed.`, threadID);
			}
		}

		// ৫. সিঙ্গেল অ্যাপ্রুভ (শুধু নাম্বার)
		const index = parseInt(input, 10) - 1;
		if (!Number.isNaN(index) && pendingList[index]) {
			const group = pendingList[index];
			await sendMessageSafe(
				api,
				`Congratulations! "${group.name}" group is approved by ${senderName}!`,
				group.threadID
			);
			if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
			return sendMessageSafe(api, `✅ Group '${group.name}' approved successfully!`, threadID);
		}

		return sendMessageSafe(
			api,
			"⚠️ Wrong format!, please try again with correct number or command.",
			threadID,
			messageID
		);
	}
};
