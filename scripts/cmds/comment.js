const axios = require("axios");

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

async function getStreamFromUrl(url) {
	const res = await axios.get(url, { responseType: "stream", timeout: 15000 });
	return res.data;
}

function extractPostID(raw = "") {
	const clean = String(raw).trim();
	if (/^\d{5,}$/.test(clean)) return clean;
	const patterns = [
		/posts\/(\d{5,})/i,
		/permalink\/(\d{5,})/i,
		/story_fbid=(\d{5,})/i,
		/fbid=(\d{5,})/i,
		/\/(\d{8,})(?:[/?&]|$)/i
	];
	for (const re of patterns) {
		const m = clean.match(re);
		if (m?.[1]) return m[1];
	}
	return "";
}

async function callCreateCommentPost(api, payload, postID, replyCommentID = null) {
	const fn = api.createCommentPost;
	if (typeof fn !== "function") {
		throw new Error("api.createCommentPost is not available in this FCA.");
	}

	const pid = String(postID);
	const rcid = replyCommentID ? String(replyCommentID) : null;

	return new Promise((resolve, reject) => {
		let settled = false;
		const done = (err, info) => {
			if (settled) return;
			settled = true;
			err ? reject(err) : resolve(info);
		};

		try {
			const maybePromise = fn(payload, pid, rcid, done);
			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then((info) => done(null, info)).catch((err) => done(err));
			}
		} catch (e) {
			done(e);
		}
	});
}

module.exports = {
	config: {
		name: "comment",
		aliases: ["cmt", "postcmt"],
		version: "1.0.0",
		author: "Nawab",
		countDown: 5,
		role: 2,
		shortDescription: "Comment or reply on a Facebook post",
		longDescription: "All-in-one post comment command (text, reply, photo/video, URL, sticker, mention) with delay",
		category: "admin",
		guide: {
			en:
				"{pn} <postID|link> <text> — text comment (supports @mentions)\n" +
				"{pn} reply <postID|link> <replyCommentID> <text> — reply to a comment\n" +
				"{pn} sticker <postID|link> <stickerID> [text] — sticker comment\n" +
				"{pn} url <postID|link> <shareURL> [text] — URL attachment comment\n" +
				"Reply to a photo/video with: {pn} <postID|link> [text] — media comment"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		if (!args.length) {
			return sendSafe(
				api,
				message,
				event,
				"⚠️ Usage:\n" +
				"• !comment <postID/link> <text>\n" +
				"• !comment reply <postID/link> <replyCommentID> <text>\n" +
				"• !comment sticker <postID/link> <stickerID> [text]\n" +
				"• !comment url <postID/link> <shareURL> [text]\n" +
				"• Reply to image/video with !comment <postID/link> [text]"
			);
		}

		try {
			const sub = (args[0] || "").toLowerCase();
			let postID = "";
			let replyCommentID = null;
			let text = "";
			const msgObj = {
				body: "",
				attachments: [],
				mentions: []
			};

			// ১. রিপ্লাই কমেন্ট মোড
			if (sub === "reply") {
				postID = extractPostID(args[1]);
				replyCommentID = (args[2] || "").trim();
				text = args.slice(3).join(" ").trim();
				if (!postID || !replyCommentID || !text) {
					return sendSafe(api, message, event, "⚠️ Format: !comment reply <postID/link> <replyCommentID> <text>");
				}
			}
			// ২. স্টিকার কমেন্ট মোড
			else if (sub === "sticker") {
				postID = extractPostID(args[1]);
				const stickerID = (args[2] || "").trim();
				text = args.slice(3).join(" ").trim();
				if (!postID || !stickerID) {
					return sendSafe(api, message, event, "⚠️ Format: !comment sticker <postID/link> <stickerID> [text]");
				}
				msgObj.sticker = stickerID;
			}
			// ৩. URL কমেন্ট মোড
			else if (sub === "url") {
				postID = extractPostID(args[1]);
				const shareUrl = (args[2] || "").trim();
				text = args.slice(3).join(" ").trim();
				if (!postID || !/^https?:\/\//i.test(shareUrl)) {
					return sendSafe(api, message, event, "⚠️ Format: !comment url <postID/link> <https://...> [text]");
				}
				msgObj.url = shareUrl;
			}
			// ৪. টেক্সট / মেনশন / মিডিয়া কমেন্ট মোড
			else {
				postID = extractPostID(args[0]);
				text = args.slice(1).join(" ").trim();
				if (!postID) {
					return sendSafe(api, message, event, "⚠️ Invalid postID or post link.");
				}
			}

			msgObj.body = text;

			// মেনশন পার্সিং (যদি টেক্সটে @tag থাকে)
			const eventMentions = event.mentions || {};
			for (const [uid, tag] of Object.entries(eventMentions)) {
				if (typeof tag === "string" && msgObj.body.includes(tag)) {
					msgObj.mentions.push({
						tag,
						id: String(uid),
						fromIndex: msgObj.body.indexOf(tag)
					});
				}
			}

			// রিপ্লাই করা ছবি/ভিডিও অ্যাটাচমেন্ট
			const replyAtts = event.messageReply?.attachments || [];
			if (replyAtts.length > 0) {
				for (const att of replyAtts) {
					if ((att.type === "photo" || att.type === "video" || att.type === "animated_image") && att.url) {
						try {
							const stream = await getStreamFromUrl(att.url);
							msgObj.attachments.push(stream);
						} catch (_) {}
					}
				}
			}

			if (!msgObj.body && !msgObj.sticker && !msgObj.url && msgObj.attachments.length === 0) {
				return sendSafe(api, message, event, "⚠️ Provide text, sticker, URL, or reply to a photo/video.");
			}

			// ২.৫ সেকেন্ড রেট-লিমিট সেফটি ডিলে
			await sendSafe(api, message, event, "⏳ Posting comment (2.5s delay)...");
			await delay(2500);

			const info = await callCreateCommentPost(api, msgObj, postID, replyCommentID);

			return sendSafe(
				api,
				message,
				event,
				`✅ Comment posted successfully!\n` +
				`🆔 Comment ID: ${info?.id || "N/A"}\n` +
				`💬 Total Comments: ${info?.count ?? "N/A"}\n` +
				`🔗 Link: ${info?.url || "N/A"}`
			);
		} catch (err) {
			return sendSafe(
				api,
				message,
				event,
				`❌ Failed to comment: ${err?.message || (typeof err === "object" ? JSON.stringify(err) : err)}`
			);
		}
	}
};
