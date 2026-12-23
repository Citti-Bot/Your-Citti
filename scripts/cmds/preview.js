const axios = require("axios");

function toMsgId(id) {
	if (id === undefined || id === null || id === "") return undefined;
	return String(id).valueOf();
}

function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendSafe(api, message, event, payload, replyToMessage = null) {
	const targetReply = toMsgId(replyToMessage);
	if (!targetReply && message && typeof message.reply === "function") {
		try {
			return await message.reply(payload);
		} catch (_) {}
	}

	const tid = String(event.threadID);
	if (typeof api.sendMessage !== "function") return null;

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return targetReply
			? api.sendMessage(payload, tid, targetReply)
			: api.sendMessage(payload, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const res = targetReply
				? api.sendMessage(payload, tid, cb, targetReply)
				: api.sendMessage(payload, tid, cb);
			if (res && typeof res.then === "function") res.then(resolve).catch(reject);
		} catch (e) {
			reject(e);
		}
	});
}

function extractPostID(raw = "") {
	const clean = String(raw).trim();
	if (/^\d{5,}$/.test(clean)) return clean;

	const patterns = [
		/posts\/(\d{5,})/i,
		/permalink\/(\d{5,})/i,
		/story_fbid=(\d{5,})/i,
		/fbid=(\d{5,})/i,
		/share\/p\/([A-Za-z0-9._-]+)/i,
		/\/(\d{8,})(?:[/?&]|$)/i
	];

	for (const re of patterns) {
		const m = clean.match(re);
		if (m?.[1]) return m[1];
	}
	return "";
}

function callGetPostPreview(api, postID) {
	return new Promise((resolve, reject) => {
		if (typeof api.getPostPreview !== "function") {
			return reject(new Error("api.getPostPreview is not available in this FCA."));
		}

		let settled = false;
		const done = (err, data) => {
			if (settled) return;
			settled = true;
			err ? reject(err) : resolve(data);
		};

		try {
			const maybePromise = api.getPostPreview(String(postID), done);
			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then((d) => done(null, d)).catch((e) => done(e));
			}
		} catch (e) {
			done(e);
		}
	});
}

async function getStreamSafe(url) {
	if (!url || !/^https?:\/\//i.test(url)) return null;
	try {
		const res = await axios.get(url, { responseType: "stream", timeout: 12000 });
		return res.data;
	} catch (_) {
		return null;
	}
}

module.exports = {
	config: {
		name: "preview",
		aliases: ["postinfo", "pv"],
		version: "1.0.0",
		author: "Nawab",
		countDown: 5,
		role: 0,
		shortDescription: "Get Facebook post preview details",
		longDescription: "Fetch title, header, subtitle and preview image from a post ID or link with delay",
		category: "info",
		guide: {
			en: "{pn} <postID|link> — show post preview"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		const rawInput = args.join(" ").trim() || event.messageReply?.body || "";
		const postID = extractPostID(rawInput);

		if (!postID) {
			return sendSafe(api, message, event, "⚠️ Provide a valid Facebook post ID or post link.");
		}

		try {
			await sendSafe(api, message, event, "⏳ Fetching post preview (1.5s delay)...");
			await delay(1500);

			const data = await callGetPostPreview(api, postID);
			const body =
				`📰 𝐏𝐎𝐒𝐓 𝐏𝐑𝐄𝐕𝐈𝐄𝐖\n` +
				`━━━━━━━━━━━━━━━━━━\n` +
				`🆔 ID: ${data?.postID || postID}\n` +
				`📌 Header: ${data?.header || "N/A"}\n` +
				`📝 Title: ${data?.title || "N/A"}\n` +
				`💬 Subtitle: ${data?.subtitle || "N/A"}\n` +
				`🖼️ Image: ${data?.previewImage ? "Attached" : "N/A"}`;

			const attachment = await getStreamSafe(data?.previewImage || data?.headerImage);
			if (attachment) {
				return sendSafe(api, message, event, { body, attachment: [attachment] });
			}

			return sendSafe(api, message, event, body);
		} catch (err) {
			const errMsg = err?.message || err?.error || (typeof err === "object" ? JSON.stringify(err) : err);
			return sendSafe(api, message, event, `❌ Preview failed: ${errMsg}`);
		}
	}
};
