const { createCanvas } = require('canvas');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');

module.exports = {
  config: {
    name: "status",
    aliases: ["cpanel", "sts"],
    version: "1.1.0",
    role: 2,
    author: "Nawab",
    description: "Premium Graphical Server Status",
    category: "system",
    guide: "{pn}",
    countDown: 10
  },

  onStart: async function ({ api, event, message }) {
    const { threadID, messageID } = event;
    const startTime = Date.now();
    const cacheDir = path.join(__dirname, 'cache');
    const cachePath = path.join(cacheDir, `status_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`);

    await fs.ensureDir(cacheDir);

    const width = 1600;
    const height = 1200;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    let sentMsgInfo = null;

    try {
      // ১. লাইভ Ping পরিমাপ (প্রথমে একটি হালকা রেসপন্স মেসেজ পাঠিয়ে RTT ধরা)
      const pingText = "⏳ Checking status...";
      if (message && typeof message.reply === "function") {
        sentMsgInfo = await message.reply(pingText);
      } else {
        sentMsgInfo = await new Promise((resolve) => {
          api.sendMessage(pingText, String(threadID), (err, info) => resolve(err ? null : info), String(messageID));
        });
      }
      const pingMs = Math.max(1, Date.now() - startTime);

      // ২. ব্যাকগ্রাউন্ড
      ctx.fillStyle = '#050810';
      ctx.fillRect(0, 0, width, height);

      const bgGradient = ctx.createRadialGradient(800, 390, 0, 800, 390, 950);
      bgGradient.addColorStop(0, '#1a1a3e');
      bgGradient.addColorStop(1, '#050810');
      ctx.fillStyle = bgGradient;
      ctx.fillRect(0, 0, width, height);

      // ৩. সিস্টেম ও বট মেট্রিক্স
      const cpuUsage = getCpuUsagePercent();
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = totalMem - freeMem;
      const osUptime = formatUptime(os.uptime());
      const botUptime = formatUptime(process.uptime());
      const nodeVersion = process.version;

      // ৪. মেইন সার্কেল
      drawGlowCircle(ctx, 800, 380, 195, ['#818cf8', '#6366f1', '#4f46e5'], 'rgba(99, 102, 241, 0.5)');

      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 76px Sans-serif";
      ctx.fillText("CITTI BOT", 800, 365);
      ctx.font = "36px Sans-serif";
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.fillText("SERVER STATUS", 800, 425);

      // ৫. স্ট্যাটাস বক্সেস (২ সারি × ৩ কলাম)
      // সারি ১
      drawDataBox(ctx, 320, 760, "CPU USAGE", `${cpuUsage}%`, '#818cf8');
      drawDataBox(ctx, 800, 760, "RAM USAGE", `${formatBytes(usedMem)} / ${formatBytes(totalMem)}`, '#34d399');
      drawDataBox(ctx, 1280, 760, "OS UPTIME", osUptime, '#fbbf24');

      // সারি ২
      drawDataBox(ctx, 320, 990, "PING", `${pingMs} ms`, '#38bdf8');
      drawDataBox(ctx, 800, 990, "BOT UPTIME", botUptime, '#f472b6');
      drawDataBox(ctx, 1280, 990, "NODE.JS", nodeVersion, '#a78bfa');

      // ৬. ইমেজ সেভ ও পাঠানো
      const buffer = canvas.toBuffer('image/png');
      await fs.writeFile(cachePath, buffer);

      const payload = {
        body: `✅ Server status (${pingMs} ms | Node ${nodeVersion})`,
        attachment: fs.createReadStream(cachePath)
      };

      if (message && typeof message.reply === "function") {
        await message.reply(payload);
      } else {
        await new Promise((resolve, reject) => {
          api.sendMessage(payload, String(threadID), (err, info) => {
            if (err) return reject(err);
            resolve(info);
          }, String(messageID));
        });
      }

      // আগের "Checking status..." মেসেজটি মুছে ফেলার চেষ্টা (সাপোর্ট করলে)
      if (sentMsgInfo?.messageID && typeof api.unsendMessage === "function") {
        api.unsendMessage(sentMsgInfo.messageID, () => {});
      }
    } catch (err) {
      console.error("Status command error:", err);
      const errText = `❌ Error: ${err?.message || err}`;
      if (message && typeof message.reply === "function") {
        await message.reply(errText).catch(() => {});
      } else {
        api.sendMessage(errText, String(threadID), () => {}, String(messageID));
      }
    } finally {
      await fs.remove(cachePath).catch(() => {});
    }
  }
};

// --- Helper Functions ---

function getCpuUsagePercent() {
  const cpus = os.cpus() || [];
  if (!cpus.length) return 0;
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type in cpu.times) total += cpu.times[type];
    idle += cpu.times.idle;
  }
  const usage = total > 0 ? Math.round((1 - idle / total) * 100) : 0;
  return Math.max(1, Math.min(100, usage));
}

function drawDataBox(ctx, x, y, label, value, color) {
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;

  const r = 20, w = 420, h = 165;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 + r, y - h / 2);
  ctx.lineTo(x + w / 2 - r, y - h / 2);
  ctx.quadraticCurveTo(x + w / 2, y - h / 2, x + w / 2, y - h / 2 + r);
  ctx.lineTo(x + w / 2, y + h / 2 - r);
  ctx.quadraticCurveTo(x + w / 2, y + h / 2, x + w / 2 - r, y + h / 2);
  ctx.lineTo(x - w / 2 + r, y + h / 2);
  ctx.quadraticCurveTo(x - w / 2, y + h / 2, x - w / 2, y + h / 2 - r);
  ctx.lineTo(x - w / 2, y - h / 2 + r);
  ctx.quadraticCurveTo(x - w / 2, y - h / 2, x - w / 2 + r, y - h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.font = "bold 30px Sans-serif";
  ctx.fillText(label, x, y - 22);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 40px Sans-serif";
  ctx.fillText(String(value), x, y + 38);
  ctx.restore();
}

function drawGlowCircle(ctx, x, y, radius, colors, glowColor) {
  ctx.save();
  ctx.shadowBlur = 60;
  ctx.shadowColor = glowColor;

  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[2]);

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024, sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatUptime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}
