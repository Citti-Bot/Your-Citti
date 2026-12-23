function toMsgId(id) {
	if (id === undefined || id === null || id === "") return undefined;
	return String(id).valueOf();
}

function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendSafe(api, message, event, text, replyToMessage = null) {
	const targetReply = toMsgId(replyToMessage);
	if (!targetReply && message && typeof message.reply === "function") {
		try {
			return await message.reply(text);
		} catch (_) {}
	}

	const tid = String(event.threadID);
	if (typeof api.sendMessage !== "function") return null;

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return targetReply
			? api.sendMessage(text, tid, targetReply)
			: api.sendMessage(text, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const res = targetReply
				? api.sendMessage(text, tid, cb, targetReply)
				: api.sendMessage(text, tid, cb);
			if (res && typeof res.then === "function") res.then(resolve).catch(reject);
		} catch (e) {
			reject(e);
		}
	});
}

function extractTargetUid(event, args, startIndex = 0) {
	if (event.messageReply?.senderID) return String(event.messageReply.senderID);
	const mentionKeys = Object.keys(event.mentions || {});
	if (mentionKeys.length > 0) return String(mentionKeys[0]);
	const candidate = (args[startIndex] || "").trim();
	if (/^\d{5,}$/.test(candidate)) return candidate;
	const match = candidate.match(/(?:profile\.php\?id=|\/)(\d{5,})(?:[/?&]|$)/i);
	return match?.[1] ? String(match[1]) : "";
}

module.exports = {
	config: {
		name: "friend",
		aliases: ["fr", "fnd", "acp"],
		version: "1.0.0",
		author: "Nawab",
		countDown: 5,
		role: 2,
		shortDescription: "Manage Facebook friend requests, list & suggestions",
		longDescription: "All-in-one friend manager using api.friend with delay and onReply support",
		category: "admin",
		guide: {
			en:
				"{pn} req — pending friend requests (reply number / all to accept)\n" +
				"{pn} accept <uid|name|reply> — accept a friend request\n" +
				"{pn} list [uid|reply|mention] — show friend list\n" +
				"{pn} suggest [limit] — show PYMK suggestions (reply number to add)\n" +
				"{pn} add <uid|reply|mention> — send friend request"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		const sub = (args[0] || "req").toLowerCase();
		const friendApi = api.friend;

		if (!friendApi) {
			return sendSafe(api, message, event, "❌ api.friend module is not loaded in FCA.");
		}

		try {
			// ১. requests() + onReply accept (number / all)
			if (sub === "req" || sub === "requests") {
				const requests = await friendApi.requests();
				if (!Array.isArray(requests) || requests.length === 0) {
					return sendSafe(api, message, event, "📭 No pending friend requests found.");
				}

				const slice = requests.slice(0, 20);
				let text = `👥 𝐏𝐄𝐍𝐃𝐈𝐍𝐆 𝐅𝐑𝐈𝐄𝐍𝐃 𝐑𝐄𝐐𝐔𝐄𝐒𝐓𝐒 (${requests.length})\n━━━━━━━━━━━━━━━━━━\n`;
				slice.forEach((u, i) => {
					text += `${i + 1}. ${u.name || "Unknown"} (${u.userID})\n`;
				});
				text += "\nReply with [number] or [all] to accept (2.5s delay).";

				const info = await sendSafe(api, message, event, text);
				if (info?.messageID && global.GoatBot?.onReply) {
					global.GoatBot.onReply.set(String(info.messageID), {
						commandName: module.exports.config.name,
						messageID: String(info.messageID),
						author: String(event.senderID),
						mode: "requests",
						items: slice
					});
				}
				return info;
			}

			// ২. accept(identifier)
			if (sub === "accept" || sub === "acp") {
				const uidFromTarget = extractTargetUid(event, args, 1);
				const identifier = uidFromTarget || args.slice(1).join(" ").trim();
				if (!identifier) {
					return sendSafe(api, message, event, "⚠️ Provide a UID, name, or reply to someone.");
				}
				await delay(1500);
				await friendApi.accept(identifier);
				return sendSafe(api, message, event, `✅ Accepted friend request: ${identifier}`);
			}

			// ৩. list(userID)
			if (sub === "list" || sub === "friends") {
				const targetUid = extractTargetUid(event, args, 1) || undefined;
				const list = await friendApi.list(targetUid);
				if (!Array.isArray(list) || list.length === 0) {
					return sendSafe(api, message, event, "📭 Friend list is empty or private.");
				}

				const slice = list.slice(0, 25);
				let text = `📃 𝐅𝐑𝐈𝐄𝐍𝐃 𝐋𝐈𝐒𝐓 (showing ${slice.length}/${list.length})\n━━━━━━━━━━━━━━━━━━\n`;
				slice.forEach((u, i) => {
					text += `${i + 1}. ${u.name || "Unknown"} — ${u.userID}\n`;
				});
				return sendSafe(api, message, event, text.trim());
			}

			// ৪. suggest.list(limit) + onReply add
			if (sub === "suggest" || sub === "pymk") {
				const parsedLimit = parseInt(args[1], 10);
				const limit = Number.isNaN(parsedLimit) ? 15 : Math.min(Math.max(parsedLimit, 1), 30);
				const suggestions = await friendApi.suggest.list(limit);
				if (!Array.isArray(suggestions) || suggestions.length === 0) {
					return sendSafe(api, message, event, "📭 No friend suggestions available.");
				}

				let text = `✨ 𝐅𝐑𝐈𝐄𝐍𝐃 𝐒𝐔𝐆𝐆𝐄𝐒𝐓𝐈𝐎𝐍𝐒 (${suggestions.length})\n━━━━━━━━━━━━━━━━━━\n`;
				suggestions.forEach((u, i) => {
					text += `${i + 1}. ${u.name || "Unknown"} (${u.userID})\n`;
				});
				text += "\nReply with [number] to send friend request (2.5s delay).";

				const info = await sendSafe(api, message, event, text);
				if (info?.messageID && global.GoatBot?.onReply) {
					global.GoatBot.onReply.set(String(info.messageID), {
						commandName: module.exports.config.name,
						messageID: String(info.messageID),
						author: String(event.senderID),
						mode: "suggestions",
						items: suggestions
					});
				}
				return info;
			}

			// ৫. suggest.request(userID)
			if (sub === "add" || sub === "request") {
				const targetUid = extractTargetUid(event, args, 1);
				if (!targetUid) {
					return sendSafe(api, message, event, "⚠️ Tag someone, reply to a message, or pass a numeric UID.");
				}
				await delay(2000);
				await friendApi.suggest.request(targetUid);
				return sendSafe(api, message, event, `📤 Friend request sent to ${targetUid}.`);
			}

			return sendSafe(
				api,
				message,
				event,
				"Usage: !friend req | accept <uid/name> | list [uid] | suggest [limit] | add <uid>"
			);
		} catch (err) {
			return sendSafe(api, message, event, `❌ Error: ${err?.message || err}`);
		}
	},

	onReply: async function ({ api, message, event, Reply }) {
		const { author, mode, items = [], messageID: replyMsgID } = Reply || {};
		if (String(event.senderID) !== String(author)) return;

		const friendApi = api.friend;
		if (!friendApi) return;

		const input = (event.body || "").trim().toLowerCase();
		if (input === "c" || input === "cancel") {
			if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
			return sendSafe(api, message, event, "✅ Cancelled.");
		}

		try {
			if (mode === "requests") {
				if (input === "all") {
					await sendSafe(api, message, event, `⏳ Accepting ${items.length} requests (2.5s delay)...`);
					let ok = 0;
					for (const item of items) {
						await delay(2500);
						try {
							await friendApi.accept(item.userID);
							ok++;
						} catch (_) {}
					}
					if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
					return sendSafe(api, message, event, `✅ Accepted ${ok}/${items.length} requests.`);
				}

				const idx = parseInt(input, 10) - 1;
				if (!Number.isNaN(idx) && items[idx]) {
					await delay(2000);
					await friendApi.accept(items[idx].userID);
					if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
					return sendSafe(api, message, event, `✅ Accepted ${items[idx].name || items[idx].userID}.`);
				}
			}

			if (mode === "suggestions") {
				const idx = parseInt(input, 10) - 1;
				if (!Number.isNaN(idx) && items[idx]) {
					await delay(2500);
					await friendApi.suggest.request(items[idx].userID);
					if (replyMsgID && global.GoatBot?.onReply) global.GoatBot.onReply.delete(String(replyMsgID));
					return sendSafe(api, message, event, `📤 Friend request sent to ${items[idx].name || items[idx].userID}.`);
				}
			}

			return sendSafe(api, message, event, "⚠️ Invalid reply. Use a number, [all] (for requests), or [c].", event.messageID);
		} catch (err) {
			return sendSafe(api, message, event, `❌ Failed: ${err?.message || err}`);
		}
	}
};
