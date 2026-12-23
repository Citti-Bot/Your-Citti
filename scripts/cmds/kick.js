async function sendSafe(api, message, event, text) {
	if (message && typeof message.reply === "function") {
		try {
			return await message.reply(text);
		} catch (_) {}
	}

	const tid = String(event.threadID);
	const mid = event.messageID ? String(event.messageID) : undefined;

	if (typeof api.sendMessage !== "function") return null;

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return mid ? api.sendMessage(text, tid, mid) : api.sendMessage(text, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const res = mid ? api.sendMessage(text, tid, cb, mid) : api.sendMessage(text, tid, cb);
			if (res && typeof res.then === "function") res.then(resolve).catch(reject);
		} catch (e) {
			reject(e);
		}
	});
}

async function getBotID(api) {
	if (typeof api.getCurrentUserID !== "function") return "";
	const raw = api.getCurrentUserID();
	const val = raw && typeof raw.then === "function" ? await raw : raw;
	return val ? String(val) : "";
}

async function removeUserSafe(api, uid, threadID) {
	const targetID = String(uid);
	const tid = String(threadID);

	if (typeof api.removeUserFromGroup !== "function") {
		throw new Error("removeUserFromGroup is not available");
	}

	if (api.removeUserFromGroup.constructor?.name === "AsyncFunction") {
		return api.removeUserFromGroup(targetID, tid);
	}

	return new Promise((resolve, reject) => {
		let settled = false;
		const done = (err, data) => {
			if (settled) return;
			settled = true;
			err ? reject(err) : resolve(data);
		};

		try {
			const res = api.removeUserFromGroup(targetID, tid, done);
			if (res && typeof res.then === "function") {
				res.then((d) => done(null, d)).catch((e) => done(e));
			}
		} catch (e) {
			done(e);
		}
	});
}

module.exports = {
	config: {
		name: "kick",
		version: "1.6",
		author: "Nawab",
		countDown: 5,
		role: 1,
		description: {
			vi: "Kick thành viên khỏi box chat",
			en: "Kick member out of chat box"
		},
		category: "box chat",
		guide: "{pn} @tags: Use to kick members who are tagged\n   {pn} reply: Reply to a message to kick that user"
	},

	onStart: async function ({ message, event, api }) {
		const { threadID, messageReply, mentions } = event;
		const botID = await getBotID(api);

		try {
			let isBotAdmin = false;
			if (typeof api.getThreadInfo === "function") {
				const threadInfo = await api.getThreadInfo(String(threadID));
				const adminList = Array.isArray(threadInfo?.adminIDs) ? threadInfo.adminIDs : [];
				isBotAdmin = adminList.some((admin) => {
					const aid = typeof admin === "object" ? admin?.id : admin;
					return aid && String(aid) === botID;
				});
			}

			if (!isBotAdmin) {
				return sendSafe(
					api,
					message,
					event,
					"⚠ | I am an admin in this group, but my database is old. Please un-admin me and re-admin me, or wait for the system to sync."
				);
			}

			// ১. রিপ্লাই করে কিক
			if (messageReply?.senderID) {
				const targetID = String(messageReply.senderID);
				if (botID && targetID === botID) {
					return sendSafe(api, message, event, "I can't kick myself!");
				}
				try {
					await removeUserSafe(api, targetID, threadID);
					return null;
				} catch (_) {
					return sendSafe(
						api,
						message,
						event,
						"❌ | Could not kick this user. Make sure I have enough permissions."
					);
				}
			}

			// ২. মেনশন করে কিক
			const uids = Object.keys(mentions || {});
			if (uids.length > 0) {
				const failed = [];
				for (const uid of uids) {
					const targetID = String(uid);
					if (botID && targetID === botID) continue;
					try {
						await removeUserSafe(api, targetID, threadID);
					} catch (_) {
						failed.push(targetID);
					}
				}
				if (failed.length > 0) {
					return sendSafe(
						api,
						message,
						event,
						`❌ | Could not kick: ${failed.join(", ")}. Make sure I have enough permissions.`
					);
				}
				return null;
			}

			// ৩. কোনো টার্গেট না থাকলে
			return sendSafe(
				api,
				message,
				event,
				"⚠ | Please tag the person you want to kick or reply to their message."
			);
		} catch (e) {
			console.error("Kick command error:", e?.message || e);
			return sendSafe(
				api,
				message,
				event,
				"❌ | Failed to check group info or kick member."
			);
		}
	}
};
