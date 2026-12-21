async function sendMessageSafe(api, msg, threadID, replyToMessage = null) {
	const tid = String(threadID);
	const payload = typeof msg === "string" ? msg : msg;

	if (typeof api.sendMessage !== "function") {
		throw new Error("api.sendMessage is not a function");
	}

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return replyToMessage
			? api.sendMessage(payload, tid, String(replyToMessage))
			: api.sendMessage(payload, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const maybePromise = replyToMessage
				? api.sendMessage(payload, tid, cb, String(replyToMessage))
				: api.sendMessage(payload, tid, cb);

			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then(resolve).catch(reject);
			}
		} catch (err) {
			reject(err);
		}
	});
}

async function unsendSafe(api, messageID) {
	if (!messageID || typeof api.unsendMessage !== "function") return;
	try {
		const res = api.unsendMessage(String(messageID));
		if (res && typeof res.then === "function") {
			await res;
		}
	} catch (_) {
		try {
			api.unsendMessage(String(messageID), () => {});
		} catch (_) {}
	}
}

module.exports = {
	config: {
		name: "accept",
		aliases: ["acp", "confirm"],
		version: "2.6.0",
		author: "Nawab",
		countDown: 10,
		role: 2,
		shortDescription: "Accept or delete friend requests",
		longDescription: "Manage your Facebook friend requests easily.",
		category: "Utility",
		guide: "{pn}"
	},

	onStart: async function ({ event, api, commandName }) {
		const threadID = String(event.threadID);
		const messageID = String(event.messageID);
		const senderID = String(event.senderID);

		try {
			if (!api.friend || typeof api.friend.requests !== "function") {
				return sendMessageSafe(
					api,
					"❌ api.friend.requests এই FCA বিল্ডে পাওয়া যায়নি।",
					threadID,
					messageID
				);
			}

			const listRequest = await api.friend.requests();

			if (!Array.isArray(listRequest) || listRequest.length === 0) {
				return sendMessageSafe(api, "✅ No pending friend requests found.", threadID, messageID);
			}

			let msg = "📩 𝐏𝐞𝐧𝐝𝐢𝐧𝐠 𝐅𝐫𝐢𝐞𝐧𝐝 𝐑𝐞𝐪𝐮𝐞𝐬𝐭𝐬:\n━━━━━━━━━━━━━━━━━━\n";
			listRequest.forEach((user, index) => {
				msg += `\n${index + 1}. 𝐍𝐚𝐦𝐞: ${user?.name || "Unknown"}\n𝐈𝐃: ${user?.userID || "N/A"}\n`;
			});

			const info = await sendMessageSafe(
				api,
				`${msg}\n━━━━━━━━━━━━━━━━━━\nReply with:\n➤ add <number | all>\n➤ del <number | all>`,
				threadID
			);

			if (info?.messageID && global.GoatBot?.onReply) {
				global.GoatBot.onReply.set(String(info.messageID), {
					commandName,
					messageID: String(info.messageID),
					listRequest,
					author: senderID
				});
			}
		} catch (err) {
			console.error("Accept onStart error:", err);
			return sendMessageSafe(
				api,
				`❌ Error fetching requests: ${err?.message || "API connection failed."}`,
				threadID,
				messageID
			);
		}
	},

	onReply: async function ({ event, api, Reply }) {
		const { author, listRequest, messageID } = Reply;
		if (String(event.senderID) !== String(author)) return;

		const threadID = String(event.threadID);
		const replyMsgID = String(event.messageID);

		const args = (event.body || "").trim().toLowerCase().split(/\s+/);
		const action = args[0];
		const target = args[1];

		if (!["add", "del"].includes(action) || !target) return;

		const targets =
			target === "all"
				? listRequest.map((_, i) => i + 1)
				: args
						.slice(1)
						.map(Number)
						.filter(n => Number.isInteger(n) && n >= 1 && n <= listRequest.length);

		if (targets.length === 0) {
			return sendMessageSafe(api, "❌ Invalid request number.", threadID, replyMsgID);
		}

		const success = [];
		const failed = [];

		await unsendSafe(api, messageID);

		let processingMsg = null;
		try {
			processingMsg = await sendMessageSafe(
				api,
				`⏳ Processing ${targets.length} request(s)...`,
				threadID
			);
		} catch (_) {}

		for (const index of targets) {
			const user = listRequest[index - 1];
			const requesterId = user?.userID;
			const requesterName = user?.name || requesterId || "Unknown";
			if (!requesterId) continue;

			try {
				if (action === "add") {
					if (typeof api.friend.accept !== "function") {
						throw new Error("api.friend.accept not available");
					}
					await api.friend.accept(String(requesterId));
					success.push(requesterName);
				} else {
					// আপনার friend মডিউলে decline/delete মেথড নেই; থাকলে কল করবে, না থাকলে failed-এ যাবে
					if (typeof api.friend.delete === "function") {
						await api.friend.delete(String(requesterId));
						success.push(requesterName);
					} else if (typeof api.friend.decline === "function") {
						await api.friend.decline(String(requesterId));
						success.push(requesterName);
					} else {
						failed.push(`${requesterName} (no delete method)`);
					}
				}
			} catch (_) {
				failed.push(requesterName);
			}

			await new Promise(resolve => setTimeout(resolve, 1500));
		}

		if (processingMsg?.messageID) {
			await unsendSafe(api, processingMsg.messageID);
		}

		await sendMessageSafe(
			api,
			`✅ 𝐂𝐨𝐦𝐩𝐥𝐞𝐭𝐞𝐝!\n━━━━━━━━━━━━━━━━━━\n✨ 𝐀𝐜𝐜𝐞𝐩𝐭𝐞𝐝/𝐃𝐨𝐧𝐞: ${success.length}\n❌ 𝐅𝐚𝐢𝐥𝐞𝐝: ${failed.length}\n━━━━━━━━━━━━━━━━━━\n${success.length > 0 ? "Users: " + success.join(", ") : ""}`,
			threadID,
			replyMsgID
		);

		if (global.GoatBot?.onReply) {
			global.GoatBot.onReply.delete(String(messageID));
		}
	}
};
