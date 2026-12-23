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

function callNotesFn(fn, ...args) {
	return new Promise((resolve, reject) => {
		if (typeof fn !== "function") {
			return reject(new Error("Requested notes method is not available in FCA."));
		}

		let settled = false;
		const done = (err, data) => {
			if (settled) return;
			settled = true;
			err ? reject(err) : resolve(data);
		};

		try {
			const maybePromise = fn(...args, done);
			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then((d) => done(null, d)).catch((e) => done(e));
			}
		} catch (e) {
			done(e);
		}
	});
}

module.exports = {
	config: {
		name: "notes",
		aliases: ["note"],
		version: "1.0.0",
		author: "Nawab",
		countDown: 5,
		role: 2,
		shortDescription: "Check, create, delete, or recreate Messenger notes",
		longDescription: "All-in-one api.notes command with delay and Promise-safe replies",
		category: "admin",
		guide: {
			en:
				"{pn} check — check active note\n" +
				"{pn} create [EVERYONE|FRIENDS] <text> — create a 24h note\n" +
				"{pn} delete <noteID> — delete a note\n" +
				"{pn} recreate <oldNoteID> <newText> — replace an existing note"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		const notesApi = api.notes;
		if (!notesApi) {
			return sendSafe(api, message, event, "❌ api.notes module is not loaded in FCA.");
		}

		const sub = (args[0] || "check").toLowerCase();

		try {
			// ১. বর্তমান নোট চেক
			if (sub === "check" || sub === "status") {
				await sendSafe(api, message, event, "⏳ Checking active note (1.5s delay)...");
				await delay(1500);

				const current = await callNotesFn(notesApi.check);
				if (!current) {
					return sendSafe(api, message, event, "📭 No active Messenger note found.");
				}

				const noteId = current.id || current.rich_status_id || "N/A";
				const desc = current.description || current.text || "N/A";
				return sendSafe(
					api,
					message,
					event,
					`📝 𝐀𝐂𝐓𝐈𝐕𝐄 𝐍𝐎𝐓𝐄\n🆔 ID: ${noteId}\n💬 Text: ${desc}`
				);
			}

			// ২. নতুন নোট তৈরি
			if (sub === "create" || sub === "add") {
				let idx = 1;
				let privacy = "EVERYONE";
				if (args[1] && /^(everyone|friends|close_friends)$/i.test(args[1])) {
					privacy = args[1].toUpperCase();
					idx = 2;
				}
				const text = args.slice(idx).join(" ").trim();
				if (!text) {
					return sendSafe(api, message, event, "⚠️ Format: !notes create [EVERYONE|FRIENDS] <text>");
				}

				await sendSafe(api, message, event, `⏳ Creating note (${privacy}, 2s delay)...`);
				await delay(2000);

				const status = await callNotesFn(notesApi.create, text, privacy);
				return sendSafe(
					api,
					message,
					event,
					`✅ Note created!\n📌 Status: ${typeof status === "object" ? JSON.stringify(status) : status}`
				);
			}

			// ৩. নোট ডিলিট
			if (sub === "delete" || sub === "del" || sub === "remove") {
				const noteID = (args[1] || "").trim();
				if (!noteID) {
					return sendSafe(api, message, event, "⚠️ Format: !notes delete <noteID>");
				}

				await sendSafe(api, message, event, "⏳ Deleting note (2s delay)...");
				await delay(2000);

				await callNotesFn(notesApi.delete, noteID);
				return sendSafe(api, message, event, `🗑️ Note deleted: ${noteID}`);
			}

			// ৪. রিক্রিয়েট (ডিলিট + নতুন নোট)
			if (sub === "recreate" || sub === "replace") {
				const oldNoteID = (args[1] || "").trim();
				const newText = args.slice(2).join(" ").trim();
				if (!oldNoteID || !newText) {
					return sendSafe(api, message, event, "⚠️ Format: !notes recreate <oldNoteID> <newText>");
				}

				await sendSafe(api, message, event, "⏳ Recreating note (2.5s delay)...");
				await delay(2500);

				const result = await callNotesFn(notesApi.recreate, oldNoteID, newText);
				return sendSafe(
					api,
					message,
					event,
					`♻️ Note recreated!\n🆔 Old ID: ${oldNoteID}\n✨ New Note: ${newText}\n📦 Created: ${result?.created ? "OK" : "Done"}`
				);
			}

			return sendSafe(
				api,
				message,
				event,
				"Usage: !notes check | create [EVERYONE|FRIENDS] <text> | delete <noteID> | recreate <oldNoteID> <newText>"
			);
		} catch (err) {
			const errMsg = err?.message || (typeof err === "object" ? JSON.stringify(err) : err);
			return sendSafe(api, message, event, `❌ Notes failed: ${errMsg}`);
		}
	}
};
