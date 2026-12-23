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

const ALLOWED_REACTIONS = ["❤️", "👍", "🤗", "😆", "😡", "😢", "😮"];
const ALLOWED_FONTS = ["headline", "classic", "casual", "fancy"];
const ALLOWED_BGS = ["orange", "blue", "green", "modern"];

function normalizeReaction(raw = "") {
	const clean = String(raw).trim();
	if (ALLOWED_REACTIONS.includes(clean)) return clean;
	const withoutVariation = clean.replace(/\uFE0F/g, "");
	return ALLOWED_REACTIONS.find((r) => r.replace(/\uFE0F/g, "") === withoutVariation) || "";
}

module.exports = {
	config: {
		name: "story",
		aliases: ["st", "stories"],
		version: "1.0.0",
		author: "Nawab",
		countDown: 5,
		role: 2,
		shortDescription: "Create, react, or reply to Facebook Stories",
		longDescription: "All-in-one api.story command with delay and Promise-safe replies",
		category: "admin",
		guide: {
			en:
				"{pn} create [font] [bg] <text> — create text story\n" +
				"{pn} react <storyID|url> <emoji> — react to story (❤️ 👍 🤗 😆 😡 😢 😮)\n" +
				"{pn} reply <storyID|url> <message> — reply to a story"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		const storyApi = api.story;
		if (!storyApi) {
			return sendSafe(api, message, event, "❌ api.story module is not loaded in FCA.");
		}

		const sub = (args[0] || "").toLowerCase();
		if (!sub) {
			return sendSafe(
				api,
				message,
				event,
				"⚠️ Usage:\n" +
				"• !story create [font] [bg] <text>\n" +
				"• !story react <storyID|url> <❤️|👍|🤗|😆|😡|😢|😮>\n" +
				"• !story reply <storyID|url> <message>"
			);
		}

		try {
			// ১. স্টোরি তৈরি (create)
			if (sub === "create" || sub === "post") {
				let idx = 1;
				let font = "classic";
				let bg = "blue";

				if (args[idx] && ALLOWED_FONTS.includes(args[idx].toLowerCase())) {
					font = args[idx].toLowerCase();
					idx++;
				}
				if (args[idx] && ALLOWED_BGS.includes(args[idx].toLowerCase())) {
					bg = args[idx].toLowerCase();
					idx++;
				}

				const text = args.slice(idx).join(" ").trim();
				if (!text) {
					return sendSafe(
						api,
						message,
						event,
						"⚠️ Format: !story create [headline|classic|casual|fancy] [orange|blue|green|modern] <text>"
					);
				}

				await sendSafe(api, message, event, `⏳ Creating story (${font}/${bg}, 2.5s delay)...`);
				await delay(2500);

				const res = await storyApi.create(text, font, bg);
				return sendSafe(
					api,
					message,
					event,
					`✅ Story created!\n🆔 Story ID: ${res?.storyID || "N/A"}\n🎨 Style: ${font} / ${bg}`
				);
			}

			// ২. স্টোরিতে রিঅ্যাকশন (react)
			if (sub === "react" || sub === "rxn") {
				const storyTarget = (args[1] || "").trim();
				const reaction = normalizeReaction(args.slice(2).join(" "));
				if (!storyTarget || !reaction) {
					return sendSafe(
						api,
						message,
						event,
						`⚠️ Format: !story react <storyID|url> <${ALLOWED_REACTIONS.join(" ")}>`
					);
				}

				await sendSafe(api, message, event, `⏳ Sending ${reaction} reaction (2s delay)...`);
				await delay(2000);

				await storyApi.react(storyTarget, reaction);
				return sendSafe(api, message, event, `✅ Reacted ${reaction} to story.`);
			}

			// ৩. স্টোরিতে রিপ্লাই (msg / reply)
			if (sub === "reply" || sub === "msg") {
				const storyTarget = (args[1] || "").trim();
				const replyText = args.slice(2).join(" ").trim();
				if (!storyTarget || !replyText) {
					return sendSafe(api, message, event, "⚠️ Format: !story reply <storyID|url> <message>");
				}

				await sendSafe(api, message, event, "⏳ Sending story reply (2s delay)...");
				await delay(2000);

				await storyApi.msg(storyTarget, replyText);
				return sendSafe(api, message, event, "✅ Story reply sent.");
			}

			return sendSafe(api, message, event, "⚠️ Unknown subcommand. Use create, react, or reply.");
		} catch (err) {
			const errMsg = err?.message || (typeof err === "object" ? JSON.stringify(err) : err);
			return sendSafe(api, message, event, `❌ Story action failed: ${errMsg}`);
		}
	}
};
