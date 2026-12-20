require('dotenv').config();
const express = require('express');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

// The URL and anon key are public by design; the browser needs them to talk to InsForge.
app.get('/api/config', (req, res) =>
  res.json({ url: process.env.PUBLIC_INSFORGE_URL || '', anonKey: process.env.PUBLIC_INSFORGE_ANON_KEY || '' }));

const today = () => new Date().toLocaleDateString('en-CA');
const hhmm = () => new Date().toTimeString().slice(0, 5);

const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_PORT === '465',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

async function remind(u, label, total) {
  const text = `Push-up time (${label}). You’re at ${total} of 50 push-ups today. Day ${u.day + 1} of 30.`;
  await mailer.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: u.email, subject: 'Push-up reminder', text });
  console.log(new Date().toISOString(), 'reminder sent', label, u.email);
}

// Reminders read every user's schedule and today's push-up total from InsForge with the admin key (server only).
let admin;
async function getDb() {
  if (admin) return admin.database;
  if (!process.env.INSFORGE_API_KEY || !process.env.PUBLIC_INSFORGE_URL) return null;
  const { createAdminClient } = await import('@insforge/sdk');
  admin = createAdminClient({ baseUrl: process.env.PUBLIC_INSFORGE_URL, apiKey: process.env.INSFORGE_API_KEY });
  return admin.database;
}

cron.schedule('* * * * *', async () => {
  try {
    const db = await getDb();
    if (!db) return;
    const now = hhmm();
    const { data, error } = await db.from('challenge_state').select('user_id,email,day,am_time,pm_time');
    if (error) return console.error('reminders:', error.message);
    const due = (data || []).filter((u) => u.email && (u.am_time === now || u.pm_time === now));
    if (!due.length) return;
    const { data: prog } = await db.from('daily_progress').select('user_id,am,pm,video')
      .eq('day_date', today()).in('user_id', due.map((u) => u.user_id));
    const totals = new Map((prog || []).map((p) => [p.user_id, p.am + p.pm + p.video]));
    for (const u of due) {
      const total = totals.get(u.user_id) || 0;
      if (u.am_time === now && total < 25) await remind(u, 'morning', total);
      if (u.pm_time === now && total < 50) await remind(u, 'evening', total);
    }
  } catch (e) { console.error('reminders:', e.message); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('Push-up tracker running at http://localhost:' + PORT);
  if (!process.env.INSFORGE_API_KEY) console.log('INSFORGE_API_KEY not set: email reminders are off.');
});
