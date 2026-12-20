const axios = require("axios");
const fs = require("fs");
const path = require("path");

module.exports = {
	config: {
		name: "ig",
		aliases: ["insta", "instagram", "igdl"],
		version: "1.1.0",
		author: "Nawab",
		countDown: 5,
		role: 0,
		description: "Download Instagram Profile Picture, Post, Reel, Video or Photo",
		category: "media",
		guide: {
			en: "{pn} pp <username | profile_url>\n{pn} <post/reel/video/photo_url>"
		}
	},

	onStart: async function ({ args, event, api }) {
		const threadID = String(event.threadID);

		const sendText = (text) =>
			new Promise((resolve) => {
				api.sendMessage(String(text), threadID, (err, info) => {
					if (err) console.error("[ig sendText err]:", err?.message || err);
					resolve(info || null);
				});
			});

		const sendMedia = (payload) =>
			new Promise((resolve, reject) => {
				api.sendMessage(payload, threadID, (err, info) => {
					if (err) return reject(err);
					resolve(info || null);
				});
			});

		if (!args.length) {
			return sendText(
				"!ig pp profile link or username.\n" +
				"Example: !ig pp afroza_akhi5511\n" +
				"Post/Reel: !ig <post/reel/video/photo_url>"
			);
		}

		const cacheDir = path.join(__dirname, "cache");
		await fs.promises.mkdir(cacheDir, { recursive: true });
		const tempFiles = [];

		try {
			const isProfileMode = args[0].toLowerCase() === "pp";

			// =========================================
			// 1. Profile Picture Mode (!ig pp <url/username>)
			// =========================================
			if (isProfileMode) {
				const rawInput = args.slice(1).join(" ").trim();
				if (!rawInput) {
					return sendText("!ig pp profile link or username.");
				}

				const username = extractIgUsername(rawInput);
				if (!username) {
					return sendText("!ig pp profile link or username.");
				}

				await sendText("Please wait.");

				const profile = await fetchInstagramProfile(username);
				if (!profile?.picUrl) {
					return sendText(`Failed to fetch profile picture for ${username}.`);
				}

				const filePath = path.join(cacheDir, `ig_pp_${username}_${Date.now()}.jpg`);
				await downloadFile(profile.picUrl, filePath);
				tempFiles.push(filePath);

				const captionLines = [
					`${username} profile picture generated successfully.`,
					`Name: ${profile.fullName || username}`,
					`Username: @${username}`
				];
				if (profile.followers !== null) captionLines.push(`Followers: ${profile.followers}`);
				if (profile.following !== null) captionLines.push(`Following: ${profile.following}`);
				if (profile.posts !== null) captionLines.push(`Posts: ${profile.posts}`);
				if (profile.isPrivate !== null) captionLines.push(`Private: ${profile.isPrivate ? "Yes" : "No"}`);
				if (profile.bio) captionLines.push(`Bio: ${profile.bio}`);

				return await sendMedia({
					body: captionLines.join("\n"),
					attachment: fs.createReadStream(filePath)
				});
			}

			// =========================================
			// 2. Post / Reel / Video / Photo Mode
			// =========================================
			const rawText = args.join(" ").trim();
			const urlMatch = rawText.match(/https?:\/\/(?:www\.|m\.)?instagram\.com\/[^\s]+/i);
			let url = urlMatch ? urlMatch[0] : "";

			if (!url && /^(?:www\.|m\.)?instagram\.com\/[^\s]+/i.test(rawText)) {
				url = "https://" + rawText.match(/(?:www\.|m\.)?instagram\.com\/[^\s]+/i)[0];
			}

			if (!url) {
				return sendText(
					"!ig pp profile link or username.\n" +
					"Or provide a valid Instagram post/reel/photo URL."
				);
			}

			await sendText("Please wait.");

			const mediaList = await fetchInstagramMedia(url);
			if (!mediaList.length) {
				return sendText("Failed to download media from Instagram.");
			}

			const attachments = [];
			for (let i = 0; i < Math.min(mediaList.length, 10); i++) {
				const item = mediaList[i];
				const ext = item.type === "video" ? "mp4" : "jpg";
				const filePath = path.join(cacheDir, `ig_media_${Date.now()}_${i}.${ext}`);
				await downloadFile(item.url, filePath);
				tempFiles.push(filePath);
				attachments.push(fs.createReadStream(filePath));
			}

			const caption =
				mediaList.length > 1
					? `${attachments.length} media items downloaded successfully.`
					: `Instagram ${mediaList[0].type === "video" ? "video/reel" : "photo"} downloaded successfully.`;

			return await sendMedia({
				body: caption,
				attachment: attachments.length === 1 ? attachments[0] : attachments
			});
		} catch (err) {
			console.error("IG Command Error:", err?.message || err);
			return sendText(`Error: ${err?.message || "Something went wrong."}`);
		} finally {
			for (const f of tempFiles) {
				await fs.promises.unlink(f).catch(() => {});
			}
		}
	}
};

// ---------------- Helper Functions ----------------

function extractIgUsername(input) {
	const cleaned = input.trim().replace(/^@/, "");

	// Handle instagram://user/?username=xxx
	const schemeMatch = cleaned.match(/instagram:\/\/user\/\?username=([a-zA-Z0-9._]+)/i);
	if (schemeMatch?.[1]) {
		return schemeMatch[1];
	}

	if (/^https?:\/\//i.test(cleaned)) {
		try {
			const parsed = new URL(cleaned);
			const queryUser = parsed.searchParams.get("username");
			if (queryUser && /^[a-zA-Z0-9._]{1,30}$/.test(queryUser)) {
				return queryUser;
			}

			const parts = parsed.pathname.split("/").filter(Boolean);
			if (!parts.length) return null;
			const reserved = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts", "share", "user"]);
			if (reserved.has(parts[0].toLowerCase())) return null;
			return parts[0].replace(/[^a-zA-Z0-9._]/g, "");
		} catch (_) {
			return null;
		}
	}

	return /^[a-zA-Z0-9._]{1,30}$/.test(cleaned) ? cleaned : null;
}

async function fetchInstagramProfile(username) {
	const headers = {
		"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
		"Accept": "application/json, text/plain, */*",
		"x-ig-app-id": "936619743392459"
	};

	try {
		const res = await axios.get(
			`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
			{ headers, timeout: 15000 }
		);
		const user = res?.data?.data?.user;
		if (user?.profile_pic_url_hd || user?.profile_pic_url) {
			return {
				fullName: user.full_name || username,
				picUrl: user.profile_pic_url_hd || user.profile_pic_url,
				bio: user.biography || "",
				followers: user.edge_followed_by?.count ?? null,
				following: user.edge_follow?.count ?? null,
				posts: user.edge_owner_to_timeline_media?.count ?? null,
				isPrivate: typeof user.is_private === "boolean" ? user.is_private : null
			};
		}
	} catch (_) {}

	try {
		const res = await axios.get(`https://www.instagram.com/${encodeURIComponent(username)}/`, {
			headers: {
				"User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36",
				"Accept-Language": "en-US,en;q=0.9"
			},
			timeout: 15000
		});
		const html = String(res?.data || "");
		const ogImg = matchMeta(html, "og:image");
		const ogTitle = matchMeta(html, "og:title");
		if (ogImg) {
			return {
				fullName: ogTitle ? ogTitle.split("(")[0].trim() : username,
				picUrl: decodeHtmlEntities(ogImg),
				bio: "",
				followers: null,
				following: null,
				posts: null,
				isPrivate: null
			};
		}
	} catch (_) {}

	return null;
}

async function fetchInstagramMedia(url) {
	const results = [];
	const normalizedUrl = url.split("?")[0].replace(/\/?$/, "/");

	try {
		const res = await axios.get(`${normalizedUrl}?__a=1&__d=dis`, {
			headers: {
				"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
				"Accept": "application/json, text/plain, */*",
				"x-ig-app-id": "936619743392459"
			},
			timeout: 15000
		});
		const data = res?.data;

		const item = data?.items?.[0];
		if (item) {
			if (Array.isArray(item.carousel_media) && item.carousel_media.length) {
				for (const m of item.carousel_media) {
					if (m.video_versions?.[0]?.url) results.push({ type: "video", url: m.video_versions[0].url });
					else if (m.image_versions2?.candidates?.[0]?.url) results.push({ type: "image", url: m.image_versions2.candidates[0].url });
				}
			} else if (item.video_versions?.[0]?.url) {
				results.push({ type: "video", url: item.video_versions[0].url });
			} else if (item.image_versions2?.candidates?.[0]?.url) {
				results.push({ type: "image", url: item.image_versions2.candidates[0].url });
			}
		}

		const shortcodeMedia = data?.graphql?.shortcode_media;
		if (!results.length && shortcodeMedia) {
			if (shortcodeMedia.edge_sidecar_to_children?.edges?.length) {
				for (const edge of shortcodeMedia.edge_sidecar_to_children.edges) {
					const node = edge?.node;
					if (node?.is_video && node.video_url) results.push({ type: "video", url: node.video_url });
					else if (node?.display_url) results.push({ type: "image", url: node.display_url });
				}
			} else if (shortcodeMedia.is_video && shortcodeMedia.video_url) {
				results.push({ type: "video", url: shortcodeMedia.video_url });
			} else if (shortcodeMedia.display_url) {
				results.push({ type: "image", url: shortcodeMedia.display_url });
			}
		}
	} catch (_) {}

	if (results.length) return results;

	try {
		const match = normalizedUrl.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
		if (match?.[1]) {
			const embedUrl = `https://www.instagram.com/p/${match[1]}/embed/captioned/`;
			const res = await axios.get(embedUrl, {
				headers: {
					"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
				},
				timeout: 15000
			});
			const html = String(res?.data || "");
			const videoMatch = html.match(/"video_url"\s*:\s*"([^"]+)"/i);
			if (videoMatch?.[1]) {
				results.push({ type: "video", url: unescapeJsString(videoMatch[1]) });
				return results;
			}
			const imgMatch = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i);
			if (imgMatch?.[1]) {
				results.push({ type: "image", url: decodeHtmlEntities(imgMatch[1]) });
				return results;
			}
		}
	} catch (_) {}

	try {
		const res = await axios.get(normalizedUrl, {
			headers: {
				"User-Agent": "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
			},
			timeout: 15000
		});
		const html = String(res?.data || "");
		const ogVideo = matchMeta(html, "og:video");
		const ogImage = matchMeta(html, "og:image");
		if (ogVideo) results.push({ type: "video", url: decodeHtmlEntities(ogVideo) });
		else if (ogImage) results.push({ type: "image", url: decodeHtmlEntities(ogImage) });
	} catch (_) {}

	return results;
}

async function downloadFile(fileUrl, destPath) {
	const res = await axios({
		url: fileUrl,
		method: "GET",
		responseType: "stream",
		timeout: 30000,
		headers: {
			"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
			"Referer": "https://www.instagram.com/"
		}
	});

	await new Promise((resolve, reject) => {
		const writer = fs.createWriteStream(destPath);
		res.data.pipe(writer);
		writer.on("finish", resolve);
		writer.on("error", reject);
	});
}

function matchMeta(html, property) {
	const regex = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`, "i");
	const m = html.match(regex);
	return m?.[1] || null;
}

function decodeHtmlEntities(str) {
	return String(str)
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");
}

function unescapeJsString(str) {
	return String(str)
		.replace(/\\u0026/g, "&")
		.replace(/\\\//g, "/")
		.replace(/\\"/g, '"');
}

