const axios = require("axios");

const PROFILE_EXTRA_API =
  global.GoatBot?.config?.spyProfileApi || process.env.SPY_PROFILE_API || "";

function toMsgId(id) {
  if (id === undefined || id === null || id === "") return undefined;
  return String(id).valueOf();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendSafe(api, event, payload, replyToMessage = null) {
  const tid = String(event.threadID);
  const targetReply = toMsgId(replyToMessage);

  if (typeof api.sendMessage !== "function") return null;

  if (api.sendMessage.constructor?.name === "AsyncFunction") {
    return targetReply ? api.sendMessage(payload, tid, targetReply) : api.sendMessage(payload, tid);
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

async function resolveTargetUID(api, event, args) {
  const { senderID, mentions, type, messageReply } = event;
  const rawInput = (args || []).join(" ").trim();

  if (args?.[0] && /^\d+$/.test(args[0].trim())) {
    return String(args[0].trim());
  }

  if ((type === "message_reply" || messageReply) && messageReply?.senderID) {
    return String(messageReply.senderID);
  }

  if (mentions && Object.keys(mentions).length > 0) {
    return String(Object.keys(mentions)[0]);
  }

  if (rawInput) {
    const idMatch = rawInput.match(/(?:profile\.php\?id=|\/)(\d{5,})(?:[/?&]|$)/i);
    if (idMatch?.[1]) return String(idMatch[1]);

    const slugMatch = rawInput.match(
      /(?:https?:\/\/)?(?:www\.|m\.|mbasic\.|web\.)?(?:facebook\.com|fb\.com|m\.me)\/([A-Za-z0-9._-]+)(?:[/?#]|$)/i
    );
    const slug = slugMatch?.[1];
    if (slug && !["profile.php", "people", "groups", "share", "reel", "watch"].includes(slug.toLowerCase())) {
      for (const fnName of ["getUID", "getUserID"]) {
        if (typeof api?.[fnName] === "function") {
          try {
            const res = await api[fnName](slug);
            const resolved =
              typeof res === "string" || typeof res === "number"
                ? String(res)
                : res?.[slug]?.userID || res?.userID || "";
            if (/^\d+$/.test(resolved)) return resolved;
          } catch (_) {}
        }
      }
    }
  }

  return String(senderID);
}

function pickFirstText(candidates, fallback = "N/A") {
  for (const val of candidates) {
    if (Array.isArray(val) && val.length > 0) {
      const joined = val
        .map((v) => (typeof v === "string" ? v : v?.name || v?.school || v?.employer || v?.title || ""))
        .map((s) => String(s).trim())
        .filter(Boolean)
        .join(", ");
      if (joined) return joined;
    }
    if (typeof val === "object" && val !== null) {
      const text = val.name || val.text || val.title || val.city || "";
      if (String(text).trim()) return String(text).trim();
    }
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return fallback;
}

function formatMoney(n) {
  n = Number(n) || 0;
  if (n < 1000) return String(n);
  const units = ["K", "M", "B", "T"];
  let i = -1;
  while (n >= 1000 && ++i < units.length) n /= 1000;
  return n.toFixed(1).replace(/\.0$/, "") + units[i];
}

function formatCount(val) {
  if (val === undefined || val === null || val === "" || val === "N/A") return "N/A";
  const match = String(val).match(/[\d,.]+/);
  if (!match) return String(val);
  const num = Number(match[0].replace(/,/g, ""));
  if (Number.isNaN(num)) return String(val);
  return formatMoney(num);
}

async function fetchUserInfoSafe(api, uid, usePayload, timeoutMs = 8000) {
  if (typeof api.getUserInfo !== "function") return {};
  try {
    const res = await Promise.race([
      api.getUserInfo(uid, usePayload),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    if (Array.isArray(res)) return res[0] || {};
    if (res && typeof res === "object") {
      if (res[uid] && typeof res[uid] === "object") return res[uid];
      return res;
    }
    return {};
  } catch (_) {
    return {};
  }
}

async function getStreamSafe(url, timeout = 9000) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await axios.get(url, { responseType: "stream", timeout });
    return res.data;
  } catch (_) {
    return null;
  }
}

module.exports = {
  config: {
    name: "spy",
    aliases: ["whoishe", "whoisshe", "whoami"],
    version: "4.1.0",
    role: 2,
    author: "Nawab",
    description: "get all information",
    category: "information",
    countDown: 5,
    guide: {
      en: "{pn} [@tag|reply|uid|link] — full user info, stats, avatar & cover"
    }
  },

  onStart: async function ({ event, usersData, api, args }) {
    const { threadID, messageID } = event;
    const uid = await resolveTargetUID(api, event, args);
    const nawabApiUrl = "https://nawab-api-wygb.onrender.com/api/bby";

    try {
      await delay(1000);

      const [user, deepUser, userData, allUser, threadInfo, extraProfile] = await Promise.all([
        fetchUserInfoSafe(api, uid, true, 6000),
        fetchUserInfoSafe(api, uid, false, 9000),
        usersData?.get ? usersData.get(uid).catch(() => ({})) : Promise.resolve({}),
        usersData?.getAll ? usersData.getAll().catch(() => []) : Promise.resolve([]),
        event.isGroup && typeof api.getThreadInfo === "function"
          ? api.getThreadInfo(threadID).catch(() => null)
          : Promise.resolve(null),
        PROFILE_EXTRA_API
          ? axios
              .get(PROFILE_EXTRA_API, { params: { uid }, timeout: 8000 })
              .then((r) => r?.data?.data || r?.data || {})
              .catch(() => ({}))
          : Promise.resolve({}),
      ]);

      const uData = userData || {};
      const d = uData.data || {};
      const ext = extraProfile || {};

      const threadUserInfo = Array.isArray(threadInfo?.userInfo)
        ? threadInfo.userInfo.find((u) => String(u?.id) === uid)
        : null;

      const threadNickname =
        threadInfo?.nicknames?.[uid] ||
        threadUserInfo?.alternateName ||
        "";

      const profileNickname = pickFirstText(
        [
          deepUser.alternateName,
          deepUser.alternate_name,
          deepUser.nickname,
          user.alternateName,
          user.alternate_name,
          user.nickname,
          ext.alternateName,
          ext.alternate_name,
          ext.nickname,
          d.nickname,
          uData.nickname,
        ],
        ""
      );

      // প্রোফাইলের নিকনেম অগ্রাধিকার পাবে; না থাকলে গ্রুপের নিকনেম ফলব্যাক
      const finalNickname = profileNickname || threadNickname || "NONE";

      const displayName = pickFirstText(
        [deepUser.name, user.name, threadUserInfo?.name, uData.name, ext.name, profileNickname, threadNickname],
        "Unknown"
      );

      const rawGender =
        deepUser.gender ?? user.gender ?? threadUserInfo?.gender ?? uData.gender ?? ext.gender;
      let genderText = "UNKNOWN";
      const gStr = String(rawGender ?? "").toLowerCase();
      if (rawGender === 1 || gStr === "female") genderText = "FEMALE";
      else if (rawGender === 2 || gStr === "male") genderText = "MALE";

      const verifiedText =
        typeof deepUser.isVerified === "boolean"
          ? deepUser.isVerified
            ? "𝚈𝙴𝚂✅"
            : "𝙽𝙾❎"
          : "N/A";

      const bio = pickFirstText([deepUser.bio, user.bio, uData.bio, d.bio, ext.bio]);
      const school = pickFirstText([user.school, user.education, uData.school, d.school, ext.school, ext.education]);
      const college = pickFirstText([user.college, uData.college, d.college, ext.college]);
      const workplace = pickFirstText([user.workplace, user.work, uData.workplace, d.workplace, ext.workplace, ext.work]);
      const livesIn = pickFirstText([
        deepUser.live_city,
        user.location,
        user.livesIn,
        uData.location,
        d.livesIn,
        ext.location,
        ext.livesIn,
      ]);
      const fromPlace = pickFirstText([user.hometown, user.from, uData.hometown, d.from, ext.hometown, ext.from]);
      const relationship = pickFirstText([
        user.relationshipStatus,
        user.relationship,
        uData.relationshipStatus,
        d.relationshipStatus,
        ext.relationshipStatus,
        ext.relationship,
      ]);
      const following = formatCount(
        deepUser.following ?? user.followingCount ?? user.following ?? uData.following ?? d.following ?? ext.followingCount ?? ext.following
      );
      const followers = formatCount(
        deepUser.followers ?? user.followersCount ?? user.subscriberCount ?? user.followers ?? uData.followers ?? d.followers ?? ext.followersCount ?? ext.followers
      );

      let totalTeachs = 0;
      let userTeachs = 0;
      try {
        const [totalRes, listRes] = await Promise.all([
          axios.get(`${nawabApiUrl}/total`, { timeout: 7000 }),
          axios.get(`${nawabApiUrl}/list`, { timeout: 7000 }),
        ]);

        totalTeachs = Number(totalRes?.data?.total_commands) || 0;
        const teachers = Array.isArray(listRes?.data?.teachers) ? listRes.data.teachers : [];

        const teacherStats =
          teachers.find((t) => {
            const tid = t?.uid ?? t?.user_id ?? t?.teacher_id ?? t?.id;
            return tid !== undefined && String(tid) === uid;
          }) ||
          (displayName !== "Unknown"
            ? teachers.find(
                (t) =>
                  typeof t?.teacher_name === "string" &&
                  t.teacher_name.trim().toLowerCase() === displayName.trim().toLowerCase()
              )
            : null);

        userTeachs = teacherStats ? Number(teacherStats.teach_count) || 0 : 0;
      } catch (_) {}

      const userList = Array.isArray(allUser) ? allUser : [];
      const sortedUsers = [...userList].sort((a, b) => (Number(b?.exp) || 0) - (Number(a?.exp) || 0));
      const rankIndex = sortedUsers.findIndex((u) => String(u?.userID) === uid);
      const rank = rankIndex >= 0 ? rankIndex + 1 : "N/A";

      const infoText = `╭───[ 𝗨𝗦𝗘𝗥 𝗜𝗡𝗙𝗢 ]
├‣ 𝙽𝙰𝙼𝙴: ${displayName}
├‣ 𝚄𝙸𝙳: ${uid}
├‣ 𝙶𝙴𝙽𝙳𝙴𝚁: ${genderText}
├‣ 𝙽𝙸𝙲𝙺𝙽𝙰𝙼𝙴: ${String(finalNickname).toUpperCase()}
├‣ 𝚅𝙴𝚁𝙸𝙵𝙸𝙴𝙳: ${verifiedText}
├‣ 𝙱𝙸𝙾: ${bio}
├‣ 𝚂𝙲𝙷𝙾𝙾𝙻: ${school}
├‣ 𝙲𝙾𝙻𝙻𝙴𝙶𝙴: ${college}
├‣ 𝚆𝙾𝚁𝙺𝙿𝙻𝙰𝙲𝙴: ${workplace}
├‣ 𝙻𝙸𝚅𝙴𝚂 𝙸𝙽: ${livesIn}
├‣ 𝙵𝚁𝙾𝙼: ${fromPlace}
├‣ 𝙼𝙰𝚁𝙸𝚃𝙰𝙻 𝚂𝚃𝙰𝚃𝚄𝚂: ${relationship}
├‣ 𝙵𝙾𝙻𝙻𝙾𝚆𝙸𝙽𝙶: ${following}
├‣ 𝙵𝙾𝙻𝙻𝙾𝚆𝙴𝚁𝚂: ${followers}
├‣ 𝚁𝙰𝙽𝙺: ${rank === "N/A" ? "N/A" : `#${rank}/${userList.length}`}
├‣ 𝚅𝙸𝙿 𝚄𝚂𝙴𝚁: ${uData.isVip ? "𝚈𝙴𝚂✅" : "𝙽𝙾❎"}
├‣ 𝚃𝙴𝙰𝙲𝙷: ${userTeachs} / ${totalTeachs}
╰‣ 𝙼𝙾𝙽𝙴𝚈: $${formatMoney(Number(uData.money) || 0)}

╭───[ 𝙶𝙰𝙼𝙴 𝚂𝚃𝙰𝚃𝚂 ]
├‣ 𝙲𝙾𝙸𝙽𝙵𝙻𝙸𝙿 𝚆𝙸𝙽𝚂: ${d.coinflipStats?.totalWins || 0}
├‣ 𝙲𝚁𝙰𝚂𝙷 𝚆𝙸𝙽𝚂: ${d.crashStats?.totalWins || 0}
├‣ 𝙵𝙻𝙰𝙶 𝚆𝙸𝙽𝚂: ${d.flagStats?.totalWins || 0}
├‣ 𝙼𝙸𝙽𝙴 𝚆𝙸𝙽𝚂: ${d.mineStats?.totalWins || 0}
├‣ 𝚀𝚄𝙸𝚉 𝚆𝙸𝙽𝚂: ${d.quizStats?.totalWins || 0}
├‣ 𝚂𝙸𝙲𝙱𝙾 𝚆𝙸𝙽𝚂: ${d.sicboStats?.totalWins || 0}
╰‣ 𝚂𝙻𝙾𝚃 𝚆𝙸𝙽𝚂: ${d.slotStats?.totalWins || 0}`;

      const avatarUrl =
        deepUser.profilePicUrl ||
        user.profilePicUrl ||
        `https://graph.facebook.com/${uid}/picture?height=1500&width=1500&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;

      const attachments = [];
      const avatarStream = await getStreamSafe(avatarUrl);
      if (avatarStream) attachments.push(avatarStream);

      const coverStream = await getStreamSafe(deepUser.coverPhoto);
      if (coverStream) attachments.push(coverStream);

      const msgPayload = attachments.length > 0 ? { body: infoText, attachment: attachments } : { body: infoText };
      return sendSafe(api, event, msgPayload, messageID);
    } catch (err) {
      return sendSafe(api, event, `❌ Error: ${err?.message || err}`, messageID);
    }
  },
};
