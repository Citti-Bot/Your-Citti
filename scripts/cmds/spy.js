const axios = require("axios");

const PROFILE_EXTRA_API =
  global.GoatBot?.config?.spyProfileApi || process.env.SPY_PROFILE_API || "";

async function resolveTargetUID(api, event, args) {
  const { senderID, mentions, type, messageReply } = event;
  const rawInput = (args || []).join(" ").trim();

  // ১. সরাসরি UID
  if (args?.[0] && /^\d+$/.test(args[0].trim())) {
    return String(args[0].trim());
  }

  // ২. রিপ্লাই করা মেসেজ
  if (type === "message_reply" && messageReply?.senderID) {
    return String(messageReply.senderID);
  }

  // ৩. মেনশন
  if (mentions && Object.keys(mentions).length > 0) {
    return String(Object.keys(mentions)[0]);
  }

  // ৪. Facebook লিংক থেকে ID বা username বের করা
  if (rawInput) {
    const idMatch = rawInput.match(/(?:profile\.php\?id=|\/)(\d{5,})(?:[/?&]|$)/i);
    if (idMatch?.[1]) {
      return String(idMatch[1]);
    }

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

  // ৫. খালি থাকলে কমান্ড ইউজার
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

function formatCount(val) {
  if (val === undefined || val === null || val === "" || val === "N/A") return "N/A";
  const num = Number(String(val).replace(/,/g, ""));
  if (Number.isNaN(num)) return String(val);
  return formatMoney(num);
}

module.exports = {
  config: {
    name: "spy",
    aliases: ["whoishe", "whoisshe", "whoami"],
    version: "3.2.0",
    role: 2,
    author: "Nawab",
    Description: "Combined stats with Nawab API",
    category: "information",
    countDown: 5,
  },

  onStart: async function ({ event, usersData, api, args }) {
    const { threadID, messageID } = event;
    const uid = await resolveTargetUID(api, event, args);
    const nawabApiUrl = "https://nawab-api-wygb.onrender.com/api/bby";

    try {
      const [userInfo, userData, allUser, threadInfo, extraProfile] = await Promise.all([
        typeof api.getUserInfo === "function" ? api.getUserInfo(uid).catch(() => ({})) : Promise.resolve({}),
        usersData.get(uid).catch(() => ({})),
        usersData.getAll().catch(() => []),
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

      const user = (userInfo && userInfo[uid]) || {};
      const uData = userData || {};
      const d = uData.data || {};
      const ext = extraProfile || {};

      // গ্রুপের userInfo ও nicknames থেকে ফলব্যাক সংগ্রহ
      const threadUserInfo = Array.isArray(threadInfo?.userInfo)
        ? threadInfo.userInfo.find((u) => String(u?.id) === uid)
        : null;
      const threadNickname =
        threadInfo?.nicknames?.[uid] ||
        threadUserInfo?.alternateName ||
        user.alternateName ||
        "";

      // নামের ফলব্যাক চেইন
      const displayName = pickFirstText(
        [user.name, threadUserInfo?.name, uData.name, ext.name, threadNickname],
        "Unknown"
      );

      // জেন্ডার ফলব্যাক চেইন
      const rawGender = user.gender ?? threadUserInfo?.gender ?? uData.gender ?? ext.gender;
      let genderText = "UNKNOWN";
      if (rawGender === 1 || rawGender === "FEMALE" || String(rawGender).toLowerCase() === "female") {
        genderText = "FEMALE";
      } else if (rawGender === 2 || rawGender === "MALE" || String(rawGender).toLowerCase() === "male") {
        genderText = "MALE";
      }

      // অতিরিক্ত প্রোফাইল তথ্য (FCA/DB/External API ফলব্যাক)
      const bio = pickFirstText([user.bio, uData.bio, d.bio, ext.bio]);
      const school = pickFirstText([user.school, user.education, uData.school, d.school, ext.school, ext.education]);
      const college = pickFirstText([user.college, uData.college, d.college, ext.college]);
      const workplace = pickFirstText([user.workplace, user.work, uData.workplace, d.workplace, ext.workplace, ext.work]);
      const livesIn = pickFirstText([user.location, user.livesIn, uData.location, d.livesIn, ext.location, ext.livesIn]);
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
        user.followingCount ?? user.following ?? uData.following ?? d.following ?? ext.followingCount ?? ext.following
      );
      const followers = formatCount(
        user.followersCount ?? user.subscriberCount ?? user.followers ?? uData.followers ?? d.followers ?? ext.followersCount ?? ext.followers
      );

      // --- Nawab API থেকে টিচ ডেটা সংগ্রহ (UID + Name ফলব্যাক) ---
      let totalTeachs = 0;
      let userTeachs = 0;

      try {
        const [totalRes, listRes] = await Promise.all([
          axios.get(`${nawabApiUrl}/total`, { timeout: 8000 }),
          axios.get(`${nawabApiUrl}/list`, { timeout: 8000 }),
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
      } catch (e) {
        console.log("Nawab API Fetch Failed:", e?.message || e);
      }

      // র‍্যাঙ্ক ক্যালকুলেশন
      const userList = Array.isArray(allUser) ? allUser : [];
      const sortedUsers = [...userList].sort((a, b) => (Number(b?.exp) || 0) - (Number(a?.exp) || 0));
      const rankIndex = sortedUsers.findIndex((u) => String(u?.userID) === uid);
      const rank = rankIndex >= 0 ? rankIndex + 1 : "N/A";

      const infoText = `╭───[ 𝗨𝗦𝗘𝗥 𝗜𝗡𝗙𝗢 ]
├‣ 𝙽𝙰𝙼𝙴: ${displayName}
├‣ 𝚄𝙸𝙳: ${uid}
├‣ 𝙶𝙴𝙽𝙳𝙴𝚁: ${genderText}
├‣ 𝙽𝙸𝙲𝙺𝙽𝙰𝙼𝙴: ${(threadNickname || "NONE").toUpperCase()}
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

      let attachment;
      try {
        const avatarUrl = `https://graph.facebook.com/${uid}/picture?height=1500&width=1500&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;
        const res = await axios.get(avatarUrl, { responseType: "stream", timeout: 10000 });
        attachment = res.data;
      } catch (_) {
        attachment = undefined;
      }

      const msgPayload = attachment ? { body: infoText, attachment } : { body: infoText };
      return api.sendMessage(msgPayload, threadID, messageID);
    } catch (err) {
      return api.sendMessage(`❌ Error: ${err?.message || err}`, threadID, messageID);
    }
  },
};

function formatMoney(n) {
  n = Number(n) || 0;
  if (n < 1000) return n;
  const units = ["K", "M", "B", "T"];
  let i = -1;
  while (n >= 1000 && ++i < units.length) n /= 1000;
  return n.toFixed(1).replace(/\.0$/, "") + units[i];
}
